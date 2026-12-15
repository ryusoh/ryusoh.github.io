---
paths:
    - '.github/**'
    - 'docs/**'
    - '.agents/**'
    - 'tools/**'
    - 'scripts/**'
---

# Commits, PRs, Docs & Skills Rules

- **Conventional Commits:** `type(scope): summary` with `type` in `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `build`, `ci`; optional lower-case scope (`ambient`, `nav`, `sw`, `transition`, `a11y`, `deps`, ...); imperative lower-case summary `<= 72` chars, no trailing period, no emoji or routine prefix. Wrap the body at ~72 cols explaining what and why. Squash merges use the PR title as the commit subject, so keep PR titles compliant too.
- **PR structure:** Publish as one commit with a real diff (verify `git show --stat HEAD` before pushing; on revision, amend or squash and `git push --force-with-lease`). PR body: what & why (1–2 sentences); verification (exact commands + pasted results); visual ("no visual surface" or "visual — human review required (draft)").
- **Bot commit hygiene:** `make bot-pr-check` (`tools/check_bot_pr_hygiene.py`) enforces per-commit hygiene on bot-authored commits (`docs/gates.md`).
- **GitHub Actions:** Before bumping an action in `.github/workflows/`, verify the major-version tag exists (`gh api repos/<owner>/<repo>/git/refs/tags/v<N>`). In `run:` blocks with `set -o pipefail`, use `grep -q pat <<< "$var"` and `awk 'NR==1'` instead of piping writers into `grep -q`, `head`, or `sed q` (early reader exit triggers SIGPIPE 141).
- **Docs hygiene:** `make docs-check` (`tools/doc_structure.py`) enforces two-tier docs layout (`docs/` + archived `docs/research/`), lowercase kebab-case filenames, and repo-local links. `tests/js/doc-tool-references.test.js` verifies that scripts referenced in `AGENTS.md`, `.agents/rules/`, and `.agents/skills/` exist on disk.
- **Skills, rules, and settings:** Author skills in `.agents/skills/<name>/SKILL.md` (omit `---` horizontal rules in bodies because `tools/sync_commands.py` splits frontmatter with `content.split("---", 2)`). Author rules in `.agents/rules/*.md` and settings in `.agents/settings.json`. Run `python3 tools/sync_commands.py` after any edit (`make sync-check` gates drift; `tests/js/skills.test.js` and `tools/__tests__/test_skills.py` validate skills).
- **Multi-step ledger:** On multi-step work, anchor progress in `git status`, `git log`, and either `.agents/state/` (via `tools/task_harness.py`) or the governing findings doc.
