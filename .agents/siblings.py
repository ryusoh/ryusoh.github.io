"""Run from ./siblings in any checkout. All commands are local except fetch
and any network activity of the selected make targets or custom command.
"""

import argparse
import os
from pathlib import Path
import shlex
import subprocess
import sys

GATES = {
    "ryusoh.github.io": ["gate"],
    "fund": ["verify"],
    "networking": ["precommit-docker" if sys.platform == "darwin" else "precommit"],
    "anki": ["precommit", "SKIP=1"],
}


def parse_args(argv):
    parser = argparse.ArgumentParser(prog="./siblings", description=__doc__)
    parser.add_argument(
        "--repo", action="append", choices=GATES, help="limit scope (repeatable)"
    )
    parser.add_argument(
        "--changed",
        action="store_true",
        help="only dirty or locally changed since origin/main (site: master)",
    )
    commands = parser.add_subparsers(dest="action")
    commands.add_parser("status", help="show branches and working changes (default)")
    commands.add_parser("fetch", help="refresh origin refs without changing files")
    diff = commands.add_parser("diff", help="show staged and unstaged changes together")
    diff.add_argument(
        "--base", action="store_true", help="include commits since fork from origin"
    )
    commands.add_parser("grep", help="literal tracked-text search").add_argument("text")
    for name, help_text in [
        ("check", "run sync-check (may regenerate .claude files)"),
        ("gate", "run local verification, serially (macOS networking uses Docker)"),
        (
            "run",
            "run an explicit command in each checkout, e.g. run git log -1 --oneline",
        ),
    ]:
        command = commands.add_parser(name, help=help_text)
        command.add_argument(
            "--dry-run", action="store_true", help="print commands only"
        )
        if name == "run":
            command.add_argument("argv", nargs=argparse.REMAINDER)
    args = parser.parse_args(argv)
    if args.action == "run" and args.argv[:1] == ["--"]:
        args.argv.pop(0)
    if args.action == "run" and not args.argv:
        parser.error("run requires a command")
    return args


def git(path, *args):
    return subprocess.check_output(["git", *args], cwd=path).strip()


def fork_point(path, name):
    branch = "master" if name == "ryusoh.github.io" else "main"
    return git(path, "merge-base", "HEAD", f"origin/{branch}").decode()


def command_for(args, name, path):
    if args.action == "run":
        return args.argv
    if args.action == "grep":
        return ["git", "grep", "-InF", "-e", args.text, "--"]
    if args.action == "diff":
        return ["git", "diff", fork_point(path, name) if args.base else "HEAD", "--"]
    if args.action == "fetch":
        return ["git", "fetch", "origin"]
    if args.action in ("gate", "check"):
        return ["make", *(GATES[name] if args.action == "gate" else ["sync-check"])]
    return ["git", "status", "--short", "--branch"]


def run_one(args, name, path):
    if not (path / ".git").exists() or git(path, "rev-parse", "--show-prefix"):
        raise ValueError(f"expected a checkout at {path} (check SIBLINGS_ROOT)")
    if args.changed and not git(path, "status", "--porcelain"):
        if git(path, "rev-parse", "HEAD").decode() == fork_point(path, name):
            return "unchanged"
    cmd = command_for(args, name, path)
    print(f"\n[{name}] {path}  $ {shlex.join(cmd)}", flush=True)
    if getattr(args, "dry_run", False):
        return "planned"
    env = os.environ.copy()
    env["PWD"] = str(path)
    code = subprocess.run(cmd, cwd=path, env=env).returncode
    if code == 1 and args.action == "grep":
        return "no matches"
    if code:
        raise ValueError(f"{shlex.join(cmd)} exited {code}")
    return "ok"


def main(root, current, here, *argv):
    args = parse_args(argv)
    results = {}
    for name in dict.fromkeys(args.repo or GATES):
        path = Path(here) if name == current else Path(root).resolve() / name
        try:
            results[name] = run_one(args, name, path)
        except (OSError, ValueError, subprocess.CalledProcessError) as error:
            print(f"[{name}] {error}", file=sys.stderr, flush=True)
            results[name] = "failed"
    print("\n" + " | ".join(f"{name}: {result}" for name, result in results.items()))
    if "failed" in results.values():
        return 2
    return int(args.action == "grep" and "ok" not in results.values())


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
