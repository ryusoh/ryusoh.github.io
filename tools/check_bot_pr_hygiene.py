#!/usr/bin/env python3
"""Bot PR hygiene gate: deterministic enforcement of AGENTS.md non-negotiable #10.

Unattended Jules routines (author ``google-labs-jules[bot]``) are bound by the
wording in AGENTS.md and their persona, but wording did not stop anki PR #494:
existing tests were deleted in a coverage PR, and five empty/no-op commits
(including an add-then-remove ``dummy_file.txt``) were pushed in response to
review questions. This check fails the gate on any bot-authored commit in
``<base>..HEAD`` that:

1. changes no files (empty commit),
2. adds or changes a file with zero content lines (placeholder/dummy pattern),
3. deletes lines from a test file — bot commits are append-only in tests,
4. commits stray bot artifacts (``pr_body.txt``, scratch logs, verification-run
   output — fund#692 shipped a 474-line ``verify_output.txt``),
5. touches ``eslint-suppressions.json`` from a non-refactor lane or increases
   suppressions (complexity ratchet violation).

Human-authored commits are out of scope and skipped: interactive agents may
legitimately delete or rewrite tests when the user asks.

Stdlib only.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

BOT_AUTHOR_MARKER = "google-labs-jules"

DEFAULT_BASE = "origin/master"
FALLBACK_BASE = "master"


def _git(repo: Path, *args: str) -> str:
    """Run a git command in ``repo`` and return stdout as text."""
    result = subprocess.run(
        ["git", *args],
        cwd=repo,
        capture_output=True,
        check=True,
        text=True,
    )
    return result.stdout


def _is_test_path(path: str) -> bool:
    """Match this repo's test shapes: tests/js/**, tools/__tests__/**,
    test_*.py, and *.test.* / *.spec.* JS files."""
    parts = path.split("/")
    name = parts[-1]
    return (
        "tests" in parts
        or "__tests__" in parts
        or name.startswith("test_")
        or ".test." in name
        or ".spec." in name
    )


def _is_stray_artifact(path: str) -> bool:
    """Detect stray PR draft files, scratch logs, or temporary artifacts."""
    parts = path.split("/")
    name = parts[-1].lower()
    if name in {
        "pr_body.txt",
        "pr_description.txt",
        "pr_title.txt",
        "commit_message.txt",
        "commit-message.txt",
        "commit_msg.txt",
    }:
        return True
    if name.endswith((".tmp", ".scratch", ".swp", ".log")):
        return True
    # Verification-run scratch (fund#692 shipped a 474-line verify_output.txt;
    # fund#695 shipped 6 MB of eslint_out.json / eslint_warn_out.json).
    if name == "output.txt" or name.endswith("_output.txt"):
        return True
    if name.endswith(("_out.json", "_output.json")):
        return True
    if name.startswith(("temp_", "dummy_")):
        return True
    # Stray patch/diff files (e.g. net-tools PR #212 shipped a 158-line patch.diff)
    if name in {"patch.diff", "diff.patch"} or name.endswith((".diff", ".patch")):
        return True
    return False


def _read_json_at(repo: Path, ref: str, path: str) -> dict:
    """Read and parse a JSON file at a given git revision."""
    try:
        content = _git(repo, "show", f"{ref}:{path}")
        data = json.loads(content)
        if isinstance(data, dict):
            return data
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        pass
    return {}


def _suppressions_violation(repo: Path, sha: str, path: str) -> str | None:
    """Check if a commit added new suppressions or increased counts in eslint-suppressions.json."""
    before = _read_json_at(repo, f"{sha}^", path)
    after = _read_json_at(repo, sha, path)

    for file_path, file_rules in after.items():
        if file_path not in before:
            return f"added suppression for new file {file_path}"
        if not isinstance(file_rules, dict):
            continue
        before_rules = before[file_path] if isinstance(before[file_path], dict) else {}
        for rule_name, rule_data in file_rules.items():
            if rule_name not in before_rules:
                return f"added suppression for new rule {rule_name} in {file_path}"
            after_count = (
                rule_data.get("count", 1)
                if isinstance(rule_data, dict)
                else (rule_data if isinstance(rule_data, int) else 1)
            )
            before_rule_data = before_rules[rule_name]
            before_count = (
                before_rule_data.get("count", 1)
                if isinstance(before_rule_data, dict)
                else (before_rule_data if isinstance(before_rule_data, int) else 1)
            )
            if after_count > before_count:
                return (
                    f"increased suppression count for {rule_name} in {file_path} "
                    f"({before_count} -> {after_count})"
                )
    return None


def _numstat(repo: Path, sha: str) -> list[tuple[str, str, str]]:
    """Return (added, deleted, path) rows for one commit ('-' for binary)."""
    out = _git(repo, "show", "--numstat", "--format=", sha)
    rows = []
    for line in out.splitlines():
        fields = line.split("\t")
        if len(fields) >= 3:
            rows.append((fields[0], fields[1], fields[-1]))
    return rows


def find_violations(repo: Path, base: str, head: str = "HEAD") -> list[str]:
    """Inspect bot-authored commits in ``base..head``; return violation strings."""
    revs = _git(repo, "rev-list", "--no-merges", f"{base}..{head}").split()
    violations = []
    for sha in reversed(revs):
        author = _git(repo, "show", "-s", "--format=%ae %an", sha)
        if BOT_AUTHOR_MARKER not in author:
            continue
        subject = _git(repo, "show", "-s", "--format=%s", sha).strip()
        rows = _numstat(repo, sha)
        if not rows:
            violations.append(f"{sha[:8]} empty commit: changes no files")
            continue
        for added, deleted, path in rows:
            if added == "0" and deleted == "0":
                violations.append(f"{sha[:8]} placeholder change: {path} has zero content lines")
            if deleted not in ("0", "-") and _is_test_path(path):
                violations.append(
                    f"{sha[:8]} test deletion: {path} loses {deleted} line(s)"
                    " — bot lanes are append-only in tests"
                )
            if _is_stray_artifact(path):
                violations.append(
                    f"{sha[:8]} stray artifact: {path} must not be committed"
                )
            if path == "eslint-suppressions.json" or path.endswith("/eslint-suppressions.json"):
                if not subject.startswith("refactor"):
                    violations.append(
                        f"{sha[:8]} lane violation: only Architect (refactor) may touch {path}"
                    )
                err = _suppressions_violation(repo, sha, path)
                if err:
                    violations.append(
                        f"{sha[:8]} complexity ratchet violation: {path} {err}"
                    )
    return violations


BOT_BRANCH_PREFIXES = (
    "sentinel-",
    "architect-",
    "bolt-",
    "janitor-",
    "palette-",
    "testpilot-",
    "typist-",
)


def _is_bot_context(repo: Path) -> bool:
    """Check if the current workspace or branch indicates an unattended bot run."""
    try:
        user = _git(repo, "config", "user.name").strip()
        email = _git(repo, "config", "user.email").strip()
        if BOT_AUTHOR_MARKER in user or BOT_AUTHOR_MARKER in email:
            return True
    except subprocess.CalledProcessError:
        pass
    try:
        branch = _git(repo, "branch", "--show-current").strip()
        if any(branch.startswith(prefix) for prefix in BOT_BRANCH_PREFIXES):
            return True
    except subprocess.CalledProcessError:
        pass
    return False


def find_uncommitted_violations(repo: Path, base: str = "HEAD") -> list[str]:
    """Inspect uncommitted working-tree changes against ``base`` for bot violations."""
    violations = []
    try:
        out = _git(repo, "diff", "--numstat", base)
    except subprocess.CalledProcessError:
        return []
    for line in out.splitlines():
        fields = line.split("\t")
        if len(fields) >= 3:
            added, deleted, path = fields[0], fields[1], fields[-1]
            if deleted not in ("0", "-") and _is_test_path(path):
                violations.append(
                    f"uncommitted test deletion: {path} loses {deleted} line(s)"
                    " — bot lanes are append-only in tests"
                )
            if _is_stray_artifact(path):
                violations.append(
                    f"uncommitted stray artifact: {path} must not be committed"
                )
    return violations


def _debug_context(repo: Path, base: str, head: str = "HEAD") -> str:
    """Summarize the exact refs the gate inspected, for CI log forensics.

    Without this, a red run leaves no trace of what it saw: on 2026-12-09 the
    gate failed in CI on two dependabot PRs whose identical state passed in
    every local replica, and diagnosing it required reproducing the CI
    checkout by hand. Print this block whenever the gate fails so the log
    alone explains the verdict.
    """
    lines = [f"inspected range {base}..{head}"]
    for ref in (base, head):
        try:
            lines.append(f"{ref} = {_git(repo, 'rev-parse', '--short', ref).strip()}")
        except subprocess.CalledProcessError:
            lines.append(f"{ref} = unresolvable")
    try:
        revs = _git(repo, "rev-list", "--no-merges", f"{base}..{head}").split()
    except subprocess.CalledProcessError as err:
        lines.append(f"rev-list failed: {err}")
        return "\n".join(lines)
    lines.append(f"commits in range: {len(revs)}")
    for sha in reversed(revs):
        author = _git(repo, "show", "-s", "--format=%an <%ae>", sha).strip()
        subject = _git(repo, "show", "-s", "--format=%s", sha).strip()
        marker = "bot" if BOT_AUTHOR_MARKER in author else "human"
        lines.append(f"  {sha[:8]} [{marker}] {subject} ({author})")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Fail on empty commits, placeholder files, or test deletions in bot-authored commits.",
    )
    parser.add_argument(
        "--base",
        default=DEFAULT_BASE,
        help=f"Base ref for the commit range (default: {DEFAULT_BASE}, falls back to {FALLBACK_BASE}).",
    )
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    args = parser.parse_args(argv)

    base = args.base
    try:
        _git(args.repo, "rev-parse", "--verify", base)
    except subprocess.CalledProcessError:
        if base != DEFAULT_BASE:
            print(f"❌ base ref {base!r} not found", file=sys.stderr)
            return 2
        base = FALLBACK_BASE
        try:
            _git(args.repo, "rev-parse", "--verify", base)
        except subprocess.CalledProcessError:
            print(f"❌ neither {DEFAULT_BASE} nor {FALLBACK_BASE} found", file=sys.stderr)
            return 2

    revs = _git(args.repo, "rev-list", "--no-merges", f"{base}..HEAD").split()
    violations = []
    if _is_bot_context(args.repo):
        violations.extend(find_uncommitted_violations(args.repo, "HEAD"))

    if revs:
        violations.extend(find_violations(args.repo, base))
    elif not violations:
        print("⊘ no commits in range; nothing to check")
        return 0

    if violations:
        print("❌ Bot PR hygiene violations (AGENTS.md non-negotiable #10):")
        print(_debug_context(args.repo, base))
        for violation in violations:
            print(f"  {violation}")
        print(
            "Push commits whose diff matches their message and addresses review feedback — or push nothing."
        )
        return 1
    print("✅ no bot-commit hygiene violations in range")
    return 0


if __name__ == "__main__":
    sys.exit(main())
