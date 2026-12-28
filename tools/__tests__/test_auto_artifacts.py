"""Test the trust boundary between PR CI and the default-branch writer."""

import base64
import json
from pathlib import Path
from typing import Any

import pytest
import yaml  # type: ignore[import-untyped]

from tools import artifact_metrics as metrics
from tools import auto_artifacts as auto

HEAD = "a" * 40
BASE = "b" * 40
PR = {
    "number": 42,
    "state": "open",
    "head": {"sha": HEAD, "repo": {"full_name": auto.REPO}},
    "base": {"sha": BASE},
}
TOKEN = "never-publish"
CODEX = {"id": 199175422, "login": "chatgpt-codex-connector[bot]"}


def test_workflow() -> None:
    workflow = yaml.load(
        Path(".github/workflows/pr-artifacts.yml").read_text(), Loader=yaml.BaseLoader
    )
    assert set(workflow["on"]["workflow_run"]["types"]) == {"requested", "completed"}
    assert "PR artifact events" in workflow["on"]["workflow_run"]["workflows"]
    assert "edited" in workflow["on"]["issue_comment"]["types"]
    assert workflow["on"]["schedule"]
    assert workflow["on"]["push"]["branches"] == ["master"]
    assert "github.sha" in workflow["concurrency"]["group"]
    job = workflow["jobs"]["reconcile"]
    assert job["continue-on-error"] == "true"
    assert {k for k, v in job["permissions"].items() if v == "write"} == {
        "pull-requests"
    }
    checkout, writer = job["steps"]
    assert checkout["with"] == {
        "ref": "refs/heads/master",
        "persist-credentials": "false",
    }
    assert writer["run"] == "python3 -m tools.auto_artifacts"


def test_relay() -> None:
    relay = yaml.load(
        Path(".github/workflows/pr-artifact-events.yml").read_text(),
        Loader=yaml.BaseLoader,
    )
    assert relay["permissions"] == {}
    assert set(relay["on"]["pull_request_review"]["types"]) == {
        "submitted",
        "edited",
        "dismissed",
    }
    assert relay["jobs"]["notify"]["steps"] == [
        {"run": 'echo "Refresh PR reports from the default branch"'}
    ]


def test_metrics(tmp_path: Path) -> None:
    path = tmp_path / "coverage-summary.json"
    data = {
        "lines": {"total": 25, "covered": 24},
        "branches": {"total": 0, "covered": 0},
    }
    path.write_text(json.dumps({"total": data}))
    assert metrics.metrics(path) == "9600_na"
    data["lines"]["covered"] = 26
    path.write_text(json.dumps({"total": data}))
    with pytest.raises(ValueError):
        metrics.metrics(path)


@pytest.fixture
def endpoints(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    monkeypatch.delenv("MERGE_SHA", raising=False)
    marker = {
        "code_review": {
            "status": "completed",
            "commit_sha": HEAD,
            "has_any_findings": False,
        },
        "security_review": {"commit_sha": HEAD, "has_unresolved_findings": True},
    }
    comment = {
        "user": CODEX,
        "body": f"<!-- codex-review-state:v1 {json.dumps(marker)} -->",
    }
    content = base64.b64encode(
        f"--bg-color: #000; --text-color: #ffffff; --accent-color: #123456; {TOKEN}".encode()
    ).decode()
    db: dict[str, Any] = {
        "pulls?per_page=100&page=1": [{**PR, "head": {"repo": None}}, PR],
        "pulls/42": PR,
        "pulls/42/files?per_page=100&page=1": [
            {"filename": f"js/{TOKEN}.js", "previous_filename": "css/style.css"},
            {"filename": "AGENTS.md"},
            {"filename": "tests/a.py"},
            {"filename": "doc.md"},
            {"filename": "unclassified"},
        ],
        "pulls/42/reviews?per_page=100&page=1": [
            {"state": "APPROVED", "commit_id": HEAD},
            {"state": "CHANGES_REQUESTED", "commit_id": BASE},
        ],
        "issues/42/comments?per_page=100&page=1": [
            comment,
            {"user": CODEX, "body": TOKEN},
            {"user": {"id": 1}, "body": comment["body"]},
        ],
        f"pulls/42/artifacts?commit_oid={HEAD}": [],
        f"contents/{auto.THEME}?ref={BASE}": {"content": content},
        f"contents/{auto.THEME}?ref={HEAD}": {"content": content},
        f"actions/workflows/ci.yml/runs?event=pull_request&head_sha={HEAD}&per_page=1": {
            "workflow_runs": [
                {
                    "id": 19,
                    "run_attempt": 2,
                    "conclusion": "success",
                    "head_repository": {"full_name": auto.REPO},
                }
            ]
        },
        "actions/runs/19/artifacts?per_page=100": {
            "artifacts": [
                {"name": f"pr-metrics-v1-42-{BASE}-2-9700_na", "expired": False}
            ]
        },
        "writes": {},
    }

    def fake(*args: str) -> str:
        assert args[:2] == ("gh", "api")
        path = args[2].removeprefix(auto.ROOT + "/")
        if len(args) == 3:
            return json.dumps(db[path])
        assert path.startswith("pulls/42/artifacts/automatic-")
        assert args[3:5] == ("-X", "PUT")
        assert f"commit_oid={HEAD}" in args
        assert TOKEN not in args[-1]
        assert HEAD in args[-1]
        if db.get("error") == path:
            raise OSError(TOKEN)
        db["writes"][path.split("/")[-1]] = args[-1][5:]
        return "{}"

    monkeypatch.setattr(auto, "run", fake)
    monkeypatch.setattr(
        auto,
        "snapshot",
        lambda url, sha, *, merged: {
            "statusCheckRollup": [{"state": "SUCCESS", "name": TOKEN}]
        },
    )
    return db


def test_all_and_repeat(endpoints: dict[str, Any]) -> None:
    auto.main()
    sent = endpoints["writes"]
    assert "97%" in sent["automatic-verification"]
    assert len(sent) == 4
    assert "#000" in sent["automatic-visual"]
    assert "Interface" in sent["automatic-architecture"]
    assert "APPROVED" in sent["automatic-review"]
    assert "CHANGES_REQUESTED" not in sent["automatic-review"]
    assert "unresolved findings" in sent["automatic-review"]
    endpoints[f"pulls/42/artifacts?commit_oid={HEAD}"] = [
        {"creator": {"login": auto.BOT}, "body": body, "name": name, "commit_oid": HEAD}
        for name, body in sent.items()
    ]
    sent.clear()
    auto.main()
    assert not sent
    endpoints[f"pulls/42/artifacts?commit_oid={HEAD}"][0]["creator"] = None
    auto.main()
    assert len(sent) == 1


def test_stale(endpoints: dict[str, Any]) -> None:
    endpoints["pulls/42"] = {**PR, "head": {"sha": BASE}}
    auto.main()
    assert not endpoints["writes"]


def test_retry(endpoints: dict[str, Any], capsys: pytest.CaptureFixture[str]) -> None:
    endpoints["error"] = "pulls/42/artifacts/automatic-architecture"
    endpoints[f"contents/{auto.THEME}?ref={HEAD}"] = {}
    endpoints["issues/42/comments?per_page=100&page=1"] = [{}]
    endpoints["actions/runs/19/artifacts?per_page=100"]["artifacts"][0]["name"] = (
        f"pr-metrics-v1-42-{BASE}-2-99999_na"
    )
    auto.main()
    assert list(endpoints["writes"]) == ["automatic-verification"]
    output = capsys.readouterr().out
    assert output.count("::warning::") == 4 and TOKEN not in output


def test_early_event(endpoints: dict[str, Any]) -> None:
    endpoints["actions/runs/19/artifacts?per_page=100"]["artifacts"][0]["name"] = (
        f"pr-metrics-v1-42-{BASE}-1-9800_na"
    )
    endpoints["pulls/42/files?per_page=100&page=1"] = [{"filename": "README.md"}]
    endpoints["pulls/42/reviews?per_page=100&page=1"] = []
    auto.main()
    assert "pending" in endpoints["writes"]["automatic-verification"]
    assert len(endpoints["writes"]) == 3


def test_hostile_css(endpoints: dict[str, Any]) -> None:
    data = endpoints[f"contents/{auto.THEME}?ref={HEAD}"]
    data["content"] = base64.b64encode(
        b"--bg-color: #000; --text-color: #ffffff; --accent-color: url(https://example.invalid);"
    ).decode()
    auto.main()
    assert "automatic-visual" not in endpoints["writes"]
    assert len(endpoints["writes"]) == 3


def test_merge(endpoints: dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    sha = "c" * 40
    monkeypatch.setenv("MERGE_SHA", sha)
    merged = dict(
        PR,
        state="closed",
        merged_at="now",
        merge_commit_sha=sha,
        base={"sha": BASE, "ref": "master"},
    )
    endpoints[f"commits/{sha}/pulls?per_page=100&page=1"] = [
        PR,
        {**merged, "merge_commit_sha": BASE},
        {**merged, "merged_at": None},
        {**merged, "base": {"sha": BASE, "ref": "other"}},
        merged,
    ]
    seen = []

    def snapshot(url: str, head: str, *, merged: bool) -> dict[str, Any]:
        seen.append((head, merged))
        return {"statusCheckRollup": []}

    monkeypatch.setattr(auto, "snapshot", snapshot)
    endpoints["pulls/42"] = dict(merged, merge_commit_sha=BASE)
    auto.main()
    assert not endpoints["writes"]
    endpoints["pulls/42"] = merged
    auto.main()
    assert seen == [(HEAD, True), (HEAD, True)]
    assert len(endpoints["writes"]) == 4
