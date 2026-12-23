"""Exercise the workspace CLI with disposable Git checkouts and no network."""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SITE = Path(__file__).resolve().parents[2]


class SiblingTests(unittest.TestCase):
    def setUp(self):
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        temp = tempfile.TemporaryDirectory(prefix="workspace with spaces ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.site = self.root / "ryusoh.github.io"
        self.fund = self.root / "fund"
        for path, branch in [(self.site, "master"), (self.fund, "main")]:
            path.mkdir()
            self.git(path, "init", "-q", "-b", branch)
            (path / "sample").write_text("-a.b c\n")
            self.git(path, "add", "sample")
            self.git(path, "commit", "-qm", "initial")
            self.git(path, "update-ref", f"refs/remotes/origin/{branch}", "HEAD")
        (self.site / ".agents").mkdir()
        shutil.copy(SITE / ".agents/siblings.py", self.site / ".agents")
        shutil.copy(SITE / "siblings", self.site)
        self.git(self.site, "add", "siblings", ".agents/siblings.py")
        self.git(self.site, "commit", "-qm", "local change")

    def git(self, path, *args):
        subprocess.run(
            [
                "git",
                "-c",
                "user.name=test",
                "-c",
                "user.email=test@example.org",
                "-c",
                "commit.gpgsign=false",
                "-c",
                "core.hooksPath=/dev/null",
                *args,
            ],
            cwd=path,
            env=self.env,
            check=True,
        )

    def cli(self, *args, code=0, site=None):
        env = self.env.copy()
        env["GIT_DIR"] = str(self.root / "foreign.git")
        env.pop("SIBLINGS_ROOT", None)
        result = subprocess.run(
            [str((site or self.site) / "siblings"), *args],
            cwd=self.fund,
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, code, result.stderr + result.stdout)
        return result.stdout

    def test_change_selection_and_base_diff(self):
        args = ("--repo", "fund", "--repo", self.site.name, "--changed")
        self.assertIn("fund: unchanged", self.cli(*args))
        (self.fund / "new").touch()
        self.assertIn("?? new", self.cli(*args))
        self.assertIn("diff --git a/siblings", self.cli(*args, "diff", "--base"))

    def test_literal_search(self):
        self.assertIn(
            "sample:1:-a.b c", self.cli("--repo", "fund", "grep", "--", "-a.b c")
        )
        self.cli("--repo", "fund", "grep", "a.*", code=1)

    def test_missing_repo_does_not_hide_later_results(self):
        out = self.cli("--repo", "anki", "--repo", "fund", "gate", "--dry-run", code=2)
        self.assertIn("make verify", out)
        self.assertIn("anki: failed | fund: planned", out)

    def test_custom_command_and_failure(self):
        self.cli("--repo", "fund", "run", "touch", "literal $(false)")
        self.assertTrue((self.fund / "literal $(false)").exists())
        self.cli("--repo", "fund", "run", "false", code=2)

    def test_linked_checkout(self):
        linked = self.root / "nested" / "work tree"
        self.git(self.site, "worktree", "add", "-q", "--detach", str(linked))
        out = self.cli("--repo", "fund", "--repo", self.site.name, site=linked)
        self.assertIn(str(linked), out)
        self.assertIn(str(self.fund), out)
