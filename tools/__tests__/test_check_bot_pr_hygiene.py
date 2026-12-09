"""Tests for tools/check_bot_pr_hygiene.py — the Jules bot PR hygiene gate."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from tools.check_bot_pr_hygiene import _is_stray_artifact, find_violations, main  # noqa: E402

BOT_NAME = "google-labs-jules[bot]"
BOT_EMAIL = "161369871+google-labs-jules[bot]@users.noreply.github.com"


def _git(repo: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=repo, capture_output=True, check=True)


def _commit(repo: Path, message: str, bot: bool = True, allow_empty: bool = False) -> None:
    name = BOT_NAME if bot else "Dev"
    email = BOT_EMAIL if bot else "dev@example.com"
    args = ["-c", f"user.email={email}", "-c", f"user.name={name}", "commit", "-m", message]
    if allow_empty:
        args.append("--allow-empty")
    _git(repo, *args)


def _write_and_commit(repo: Path, path: str, content: str, message: str, bot: bool = True) -> None:
    target = repo / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content)
    _git(repo, "add", path)
    _commit(repo, message, bot=bot)


@pytest.fixture(scope="module")
def _template_repo(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Build the base git repo once per module instead of 4x git spawns per test."""
    base = tmp_path_factory.mktemp("hygiene_template") / "repo"
    base.mkdir()
    _git(base, "init", "-b", "master")
    (base / "README.md").write_text("x\n")
    _git(base, "add", "README.md")
    _commit(base, "init", bot=False)
    _git(base, "checkout", "-b", "bot-branch")
    return base


@pytest.fixture()
def repo(_template_repo: Path, tmp_path: Path) -> Path:
    """A git repo with one human commit on master and a bot branch checked out."""
    dest = tmp_path / "repo"
    shutil.copytree(_template_repo, dest)
    return dest


def test_clean_bot_test_addition_passes(repo: Path) -> None:
    _write_and_commit(
        repo, "tests/js/widget.test.js", "test('x', () => { expect(1).toBe(1); });\n", "add tests"
    )
    assert find_violations(repo, "master") == []


def test_bot_jest_test_deletion_flagged(repo: Path) -> None:
    _write_and_commit(repo, "tests/js/widget.test.js", "a\ndescribe('x', () => {});\n", "add tests")
    _write_and_commit(repo, "tests/js/widget.test.js", "a\n", "rewrite tests")
    violations = find_violations(repo, "master")
    assert any("test deletion" in v and "tests/js/widget.test.js" in v for v in violations)


def test_bot_pytest_deletion_flagged(repo: Path) -> None:
    _write_and_commit(repo, "tools/__tests__/test_widget.py", "a = 1\nb = 2\n", "add tool test")
    _write_and_commit(repo, "tools/__tests__/test_widget.py", "a = 1\n", "trim tool test")
    violations = find_violations(repo, "master")
    assert any("test deletion" in v for v in violations)


def test_bot_production_deletion_not_flagged(repo: Path) -> None:
    _write_and_commit(repo, "js/core.js", "a = 1\nb = 2\n", "add prod code")
    _write_and_commit(repo, "js/core.js", "a = 1\n", "trim prod code")
    assert find_violations(repo, "master") == []


def test_bot_empty_commit_flagged(repo: Path) -> None:
    _commit(repo, "responding to feedback", allow_empty=True)
    violations = find_violations(repo, "master")
    assert any("empty commit" in v for v in violations)


def test_bot_zero_content_file_flagged(repo: Path) -> None:
    _write_and_commit(repo, "dummy_file.txt", "", "add placeholder")
    violations = find_violations(repo, "master")
    assert any("placeholder" in v and "dummy_file.txt" in v for v in violations)


def test_bot_stray_artifact_flagged(repo: Path) -> None:
    _write_and_commit(repo, "pr_body.txt", "Some PR body text\n", "perf(cursor): test")
    violations = find_violations(repo, "master")
    assert any("stray artifact" in v and "pr_body.txt" in v for v in violations)


@pytest.mark.parametrize(
    "path",
    [
        "verify_output.txt",
        "output.txt",
        "jest_run.log",
        "logs/verify_output.txt",
        "pr_title.txt",
        "commit_message.txt",
        "commit-message.txt",
        "commit_msg.txt",
        "eslint_out.json",
        "eslint_warn_out.json",
        "patch.diff",
        "scratch.patch",
        "js/temp.diff",
    ],
)
def test_bot_stray_scratch_and_log_files_flagged(repo: Path, path: str) -> None:
    """fund#692 shipped a 474-line verify_output.txt and fund#695 shipped ~6 MB
    of eslint_out.json / eslint_warn_out.json; logs and run output are stray."""
    _write_and_commit(repo, path, "run output\n", "test: add file")
    violations = find_violations(repo, "master")
    assert any("stray artifact" in v and path.split("/")[-1] in v for v in violations)


@pytest.mark.parametrize("path", ["docs/output.md", "CHANGELOG.md", "js/output.js"])
def test_similar_named_real_files_not_flagged(repo: Path, path: str) -> None:
    _write_and_commit(repo, path, "real content\n", "feat: add real file")
    assert find_violations(repo, "master") == []


def test_bot_uncommitted_stray_log_flagged(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _git(repo, "checkout", "-b", "testpilot-coverage")
    (repo / "verify_output.txt").write_text("474 lines of scratch\n")
    _git(repo, "add", "verify_output.txt")
    assert main(["--repo", str(repo), "--base", "master"]) == 1
    assert "uncommitted stray artifact" in capsys.readouterr().out


def test_bot_suppressions_addition_flagged(repo: Path) -> None:
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        '{"js/core.js": {"complexity": {"count": 1}}}\n',
        "refactor(core): add suppression",
    )
    violations = find_violations(repo, "master")
    assert any("complexity ratchet violation" in v and "added suppression" in v for v in violations)


def test_bot_suppressions_increase_flagged(repo: Path) -> None:
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        '{"js/core.js": {"complexity": {"count": 1}}}\n',
        "init suppressions",
        bot=False,
    )
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        '{"js/core.js": {"complexity": {"count": 2}}}\n',
        "refactor(core): increase count",
        bot=True,
    )
    violations = find_violations(repo, "master")
    assert any("complexity ratchet violation" in v and "increased suppression count" in v for v in violations)


def test_bot_suppressions_prune_allowed(repo: Path) -> None:
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        '{"js/core.js": {"complexity": {"count": 1}}}\n',
        "init suppressions",
        bot=False,
    )
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        "{}\n",
        "refactor(core): cut complexity",
        bot=True,
    )
    assert find_violations(repo, "master") == []


def test_bot_non_architect_suppression_touch_flagged(repo: Path) -> None:
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        '{"js/core.js": {"complexity": {"count": 1}}}\n',
        "init suppressions",
        bot=False,
    )
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        "{}\n",
        "perf(core): optimize loops",
        bot=True,
    )
    violations = find_violations(repo, "master")
    assert any("lane violation: only Architect (refactor) may touch" in v for v in violations)


def test_human_test_deletion_ignored(repo: Path) -> None:
    _write_and_commit(repo, "tests/js/widget.test.js", "a = 1\nb = 2\n", "add tests", bot=False)
    _write_and_commit(repo, "tests/js/widget.test.js", "a = 1\n", "rewrite tests", bot=False)
    _write_and_commit(repo, "pr_body.txt", "notes\n", "add notes", bot=False)
    _write_and_commit(
        repo,
        "eslint-suppressions.json",
        '{"js/core.js": {"complexity": {"count": 1}}}\n',
        "human suppression",
        bot=False,
    )
    _commit(repo, "human empty commit", bot=False, allow_empty=True)
    assert find_violations(repo, "master") == []


def test_main_returns_1_with_violations(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _commit(repo, "empty", allow_empty=True)
    assert main(["--repo", str(repo), "--base", "master"]) == 1
    assert "empty commit" in capsys.readouterr().out


def test_main_prints_inspected_range_on_violation(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """A red gate must show what it inspected — the 2026-12-09 dependabot PRs
    failed here with no trace, costing a manual CI replica to exonerate."""
    _commit(repo, "empty", allow_empty=True)
    assert main(["--repo", str(repo), "--base", "master"]) == 1
    out = capsys.readouterr().out
    assert "inspected range master..HEAD" in out
    assert "commits in range: 1" in out
    assert f"[bot] empty ({BOT_NAME}" in out


def test_main_debug_context_marks_human_and_bot_commits(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _write_and_commit(repo, "tests/js/widget.test.js", "x = 1\n", "add tests", bot=False)
    _commit(repo, "empty", allow_empty=True)
    assert main(["--repo", str(repo), "--base", "master"]) == 1
    out = capsys.readouterr().out
    assert "[human] add tests (Dev" in out
    assert "[bot] empty" in out


def test_main_returns_0_when_clean(repo: Path) -> None:
    _write_and_commit(repo, "tests/js/widget.test.js", "x = 1\n", "add tests")
    assert main(["--repo", str(repo), "--base", "master"]) == 0


def test_main_returns_0_on_empty_range(repo: Path) -> None:
    _git(repo, "checkout", "master")
    assert main(["--repo", str(repo), "--base", "master"]) == 0


def test_main_returns_2_on_missing_base(repo: Path) -> None:
    assert main(["--repo", str(repo), "--base", "no-such-ref"]) == 2


def test_bot_uncommitted_test_deletion_flagged(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    _write_and_commit(repo, "tests/js/widget.test.js", "a\nb\n", "init test", bot=False)
    _git(repo, "checkout", "-b", "sentinel-fix")
    (repo / "tests/js/widget.test.js").write_text("a\n")
    assert main(["--repo", str(repo), "--base", "master"]) == 1
    assert "uncommitted test deletion" in capsys.readouterr().out


def test_human_uncommitted_test_deletion_ignored(repo: Path) -> None:
    _git(repo, "checkout", "master")
    _write_and_commit(repo, "tests/js/widget.test.js", "a\nb\n", "init test", bot=False)
    (repo / "tests/js/widget.test.js").write_text("a\n")
    assert main(["--repo", str(repo), "--base", "master"]) == 0


def test_all_stray_artifact_patterns_are_gitignored() -> None:
    """Ensure every artifact pattern rejected by check_bot_pr_hygiene is covered by .gitignore.

    This prevents drift between the hygiene gate and git's staging layer, ensuring
    agents mechanically cannot stage forbidden scratch or verification files.
    """
    repo_root = Path(__file__).resolve().parent.parent.parent
    sample_artifacts = [
        "pr_body.txt",
        "pr_description.txt",
        "pr_title.txt",
        "commit_message.txt",
        "commit-message.txt",
        "commit_msg.txt",
        "precommit.log",
        "verify.log",
        "temp_notes.tmp",
        "scratch.scratch",
        "test.swp",
        "output.txt",
        "verify_output.txt",
        "eslint_out.json",
        "test_output.json",
        "patch.diff",
        "diff.patch",
    ]
    for path in sample_artifacts:
        assert _is_stray_artifact(path), f"{path} should be detected as stray"
    res = subprocess.run(
        ["git", "check-ignore", "--", *sample_artifacts],
        cwd=repo_root,
        capture_output=True,
        text=True,
    )
    ignored = set(res.stdout.splitlines())
    missing = [path for path in sample_artifacts if path not in ignored]
    assert not missing, f"stray artifacts not covered by .gitignore: {missing}"
