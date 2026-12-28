"""Exercise the publication boundary without using GitHub credentials."""

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tools import pr_artifacts as artifacts

SHA = "a" * 40
PR = {
    "headRefOid": SHA,
    "state": "OPEN",
    "isCrossRepository": False,
    "statusCheckRollup": [
        {"name": "secret", "conclusion": "SUCCESS"},
        {"state": "FAILURE"},
        {"state": "secret"},
        {},
    ],
}


@pytest.fixture
def evidence(tmp_path: Path) -> list[str]:
    visual: dict[str, Any] = {"steps": ["load", "filter"]}
    for file in ["before.png", "after.png", "demo.mp4"]:
        payload = b"1234ftyp" if file.endswith("mp4") else b"\x89PNG\r\n\x1a\n"
        (tmp_path / file).write_bytes(payload)
        visual[file] = hashlib.sha256(payload).hexdigest()
    data = {
        "sha": SHA,
        "checks": [["unit", "passed"]],
        "coverage": 94.5,
        "visual": visual,
        "review": [["privacy", "residual", "low"]],
        "architecture": [["coordinator", "GitHub"]],
    }
    (tmp_path / "public.json").write_text(json.dumps(data))
    return ["42", SHA, "--evidence", str(tmp_path)]


@pytest.fixture
def uploads(monkeypatch: pytest.MonkeyPatch) -> dict[str, str]:
    sent = {}

    def fake(*args: str, cwd: Path | None = None) -> str:
        if args == ("git", "rev-parse", "HEAD"):
            return SHA
        if args[:3] == ("gh", "pr", "view"):
            return json.dumps(PR)
        assert args[:4] == (
            "gh",
            "pr-artifact",
            "publish",
            f"https://github.com/{artifacts.REPO}/pull/42",
        )
        assert args[6:9] == ("--commit", SHA, "--body-file")
        assert cwd
        sent[args[5]] = (cwd / args[9]).read_text()
        if args[5] == "agent-visual":
            assert args[10:] == (
                "--attach",
                "./before.png",
                "--attach",
                "./after.png",
                "--attach",
                "./demo.mp4",
            )
            assert (cwd / "after.png").is_file()
        if args[5] == "agent-verification":
            raise OSError("secret")
        return ""

    monkeypatch.setattr(artifacts, "run", fake)
    return sent


def test_publish(
    evidence: list[str], uploads: dict[str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    assert artifacts.main(evidence) == 0
    assert "residual" in uploads["agent-review"]
    assert "coordinator --> GitHub" in uploads["agent-architecture"]
    assert "filter" in uploads["agent-visual"]
    for value in (
        "success: 1",
        "failure: 1",
        "pending: 1",
        "other: 1",
        "94.5%",
        "unit: passed",
    ):
        assert value in uploads["agent-verification"]
    assert all(SHA in body and "secret" not in body for body in uploads.values())
    err = capsys.readouterr().err
    assert "Warning" in err and "secret" not in err


def test_preview(
    evidence: list[str], uploads: dict[str, str], capsys: pytest.CaptureFixture[str]
) -> None:
    assert artifacts.main([*evidence, "--preview"]) == 0
    assert "mermaid" in capsys.readouterr().out
    assert not uploads
    assert artifacts.main(evidence[:2]) == 0
    assert list(uploads) == ["agent-verification"]
    assert "No checks" in artifacts.verification({"statusCheckRollup": []}, {})


@pytest.mark.parametrize(
    "field,value",
    [
        ("sha", "b" * 40),
        ("private", "secret"),
        ("coverage", 101),
        ("checks", [["[link](url)", "passed"]]),
        ("coverage", True),
    ],
)
def test_invalid(
    evidence: list[str], uploads: dict[str, str], tmp_path: Path, field: str, value: Any
) -> None:
    path = tmp_path / "public.json"
    path.write_text(json.dumps({**json.loads(path.read_text()), field: value}))
    assert artifacts.main([*evidence, "--preview"]) == 1
    assert not uploads


def test_changed_media(
    evidence: list[str], uploads: dict[str, str], tmp_path: Path
) -> None:
    (tmp_path / "after.png").write_bytes(b"private")
    assert artifacts.main(evidence) == 0
    assert not uploads


@pytest.mark.parametrize(
    "changed",
    [{"headRefOid": "b" * 40}, {"state": "CLOSED"}, {"isCrossRepository": True}],
)
def test_race(
    monkeypatch: pytest.MonkeyPatch,
    evidence: list[str],
    capsys: pytest.CaptureFixture[str],
    changed: dict[str, Any],
) -> None:
    responses = iter([SHA, json.dumps(PR), json.dumps({**PR, **changed})])

    def fake(*args: str, cwd: Path | None = None) -> str:
        assert "publish" not in args
        return next(responses)

    monkeypatch.setattr(artifacts, "run", fake)
    assert artifacts.main(evidence) == 0
    assert next(responses, None) is None
    assert "artifacts skipped" in capsys.readouterr().err


def test_run() -> None:
    assert artifacts.run("git", "--version").startswith("git version")


def test_linked_media(
    evidence: list[str], uploads: dict[str, str], tmp_path: Path
) -> None:
    path = tmp_path / "after.png"
    target = path.rename(tmp_path / "private.png")
    path.symlink_to(target)
    assert artifacts.main([*evidence, "--preview"]) == 1
    assert not uploads
