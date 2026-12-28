"""Exercise the Pages repository's approval workflow without live reviews."""

import json
from pathlib import Path
from unittest.mock import Mock, call

import pytest
import yaml

from tools import codex_approval as approval

REPO = "owner/owner.github.io"
HEAD = "a" * 40
CODEX = {"id": 199175422, "login": "chatgpt-codex-connector[bot]", "type": "Bot"}
CLEAN = {"commit_sha": HEAD, "status": "completed", "has_unresolved_findings": False}


@pytest.fixture(autouse=True)
def environment(monkeypatch):
    monkeypatch.setenv("GITHUB_REPOSITORY", REPO)
    monkeypatch.setenv("DEFAULT_BRANCH", "master")
    monkeypatch.setenv("PR_NUMBER", "8")


def summary(code=CLEAN, security=CLEAN):
    payload = {"code_review": code, "security_review": security}
    return {
        "user": CODEX,
        "body": "<!-- codex-pull-request-review-summary -->\n"
        f"<!-- codex-review-state:v1 {json.dumps(payload)} -->",
    }


def connection(*nodes, more=False):
    return {"nodes": list(nodes), "pageInfo": {"hasNextPage": more}}


def snapshot(**updates):
    pr = {
        "state": "OPEN",
        "isDraft": False,
        "author": {"login": "owner"},
        "baseRefName": "master",
        "headRepository": {"nameWithOwner": REPO},
        "headRefOid": HEAD,
        "reviewDecision": None,
        "reviewRequests": {"totalCount": 0},
        "reviewThreads": connection({"isResolved": True}),
        "labels": connection(),
    }
    return {"data": {"repository": {"pullRequest": pr | updates}}}


def run(monkeypatch, *responses):
    api = Mock(side_effect=responses)
    monkeypatch.setattr(approval, "gh", api)
    approval.main()
    assert api.call_count == len(responses)
    return api.call_args.args


def test_record_current_review_without_native_review_requirement(monkeypatch):
    comments = [
        [],
        [
            summary(
                security=dict(
                    CLEAN, has_any_findings=None, has_unresolved_findings=None
                )
            )
        ],
    ]
    reviews = [[{"state": "APPROVED", "user": {"id": 41898282}, "commit_id": "old"}]]
    args = run(
        monkeypatch, snapshot(), reviews, comments, reviews, comments, snapshot(), {}
    )
    assert args[:4] == ("api", "--method", "POST", f"repos/{REPO}/pulls/8/reviews")
    assert "event=APPROVE" in args and f"commit_id={HEAD}" in args
    assert "human sign-off" in args[-1]


@pytest.mark.parametrize(
    "comments",
    [
        [],
        [summary(), summary()],
        [dict(summary(), user=dict(CODEX, id=1))],
        [dict(summary(), body="<!-- codex-review-state:v1 {} -->")],
        [summary(code=dict(CLEAN, commit_sha="old"))],
        [summary(code=dict(CLEAN, has_unresolved_findings=True))],
        [summary(security=dict(CLEAN, status="running"))],
        [summary(security=dict(CLEAN, has_unresolved_findings=True))],
    ],
)
def test_require_trusted_complete_summary(monkeypatch, comments):
    assert "POST" not in run(monkeypatch, snapshot(), [[]], [comments])


@pytest.mark.parametrize(
    "pr",
    [
        snapshot(state="CLOSED"),
        snapshot(isDraft=True),
        snapshot(baseRefName="main"),
        snapshot(headRepository={"nameWithOwner": "fork/site"}),
        snapshot(author={"login": "github-actions"}),
        snapshot(author={"login": "github-actions[bot]"}),
        snapshot(reviewDecision="CHANGES_REQUESTED"),
        snapshot(reviewDecision="REVIEW_REQUIRED"),
        snapshot(reviewRequests={"totalCount": 1}),
        snapshot(labels=connection({"name": "Hold"})),
        snapshot(reviewThreads=connection(more=True)),
        snapshot(reviewThreads=connection({"isResolved": False})),
    ],
)
def test_hold_ineligible_requests(monkeypatch, pr):
    closed = pr["data"]["repository"]["pullRequest"]["state"] == "CLOSED"
    assert "POST" not in run(
        monkeypatch, pr, *([] if closed else [[[]], [[summary()]]])
    )


@pytest.mark.parametrize(
    "user, state",
    [
        (41898282, "DISMISSED"),
        (41898282, "APPROVED"),
        (1, "CHANGES_REQUESTED"),
        (1, "PENDING"),
    ],
)
def test_existing_review_blocks(monkeypatch, user, state):
    reviews = [[{"user": {"id": user}, "state": state, "commit_id": HEAD}]]
    assert "POST" not in run(monkeypatch, snapshot(), reviews, [[summary()]])


def test_reread_evidence_and_commit_before_write(monkeypatch):
    initial = (snapshot(), [[]], [[summary()]])
    assert "POST" not in run(monkeypatch, *initial, [[]], [[]])
    assert "POST" not in run(
        monkeypatch, *initial, [[]], [[summary()]], snapshot(headRefOid="new")
    )


def test_schedule_sweeps_ready_prs_on_master(monkeypatch):
    monkeypatch.setenv("PR_NUMBER", "")
    pages = [[{"number": 1, "draft": True}], [{"number": 2, "draft": False}]]
    monkeypatch.setattr(approval, "gh", Mock(return_value=pages))
    approve = Mock()
    monkeypatch.setattr(approval, "approve", approve)
    approval.main()
    assert "base=master&" in approval.gh.call_args.args[-1]
    assert approve.call_args_list == [call(REPO, 1), call(REPO, 2)]


def test_only_trusted_default_branch_runs_with_write_permission():
    path = Path(__file__).resolve().parents[2] / ".github/workflows/codex-approval.yml"
    workflow = yaml.load(path.read_text(), Loader=yaml.BaseLoader)
    assert set(workflow["on"]) == {"issue_comment", "schedule", "workflow_dispatch"}
    assert set(workflow["jobs"]) == {"approve"}
    job = workflow["jobs"]["approve"]
    assert job["permissions"] == {"contents": "read", "pull-requests": "write"}
    assert (
        "github.ref == format('refs/heads/{0}', github.event.repository.default_branch)"
        in job["if"]
    )
    assert "github.event.comment.user.id == 199175422" in job["if"]
    checkout, review = job["steps"]
    assert checkout["with"] == {
        "ref": "refs/heads/${{ github.event.repository.default_branch }}",
        "persist-credentials": "false",
    }
    assert review["run"] == "python3 tools/codex_approval.py"
    assert (
        review["env"]["DEFAULT_BRANCH"]
        == "${{ github.event.repository.default_branch }}"
    )


def test_code_only_security_placeholder():
    inactive = dict(
        commit_sha=None,
        status=None,
        has_any_findings=None,
        has_unresolved_findings=None,
    )
    comment = summary(security=inactive)
    assert approval.codex_review([comment], HEAD) is True
    marker = '\n<!-- codex-security-review:v1 {"status":"running"} -->'
    assert (
        approval.codex_review([dict(comment, body=comment["body"] + marker)], HEAD)
        is False
    )
    for update in (
        dict(status="running"),
        dict(status="failed"),
        dict(commit_sha="old"),
        dict(has_unresolved_findings=True),
    ):
        assert (
            approval.codex_review([summary(security=inactive | update)], HEAD) is False
        )


def test_reconcile_security_finding_without_dismissing_other_reviews(monkeypatch):
    pr = snapshot(reviewThreads=connection({"isResolved": False}))["data"][
        "repository"
    ]["pullRequest"]
    own = dict(
        id=17,
        state="APPROVED",
        user={"id": 41898282},
        commit_id=HEAD,
        body=approval.approval_body(HEAD),
    )
    reviews = [
        own,
        dict(own, id=18, user={"id": 42}),
        dict(own, id=19, body="Other workflow"),
    ]
    finding = summary(
        security=dict(commit_sha=HEAD, status="completed", has_unresolved_findings=True)
    )
    evidence = (reviews, [finding])
    api = Mock()
    monkeypatch.setattr(approval, "gh", api)
    monkeypatch.setattr(approval, "snapshot", Mock(return_value=pr))
    monkeypatch.setattr(approval, "review_data", Mock(return_value=evidence))
    approval.approve(REPO, 8)
    api.assert_called_once()
    assert api.call_args.args[:4] == (
        "api",
        "--method",
        "PUT",
        f"repos/{REPO}/pulls/8/reviews/17/dismissals",
    )
    assert approval.obsolete(reviews, HEAD, True) == []
    assert approval.obsolete(reviews, "new", True) == [17]
    api.reset_mock()
    monkeypatch.setattr(
        approval, "review_data", Mock(side_effect=[evidence, (reviews, [summary()])])
    )
    approval.approve(REPO, 8)
    api.assert_not_called()
