# Gate internals

Implementation detail and day-one measurements for the repository's preventive
gates. The binding rules still live in `AGENTS.md`; this doc is the reference
for how each gate is wired and why.

## Working across repositories

Clone the four trusted checkouts side by side using their GitHub names.
Each `./siblings` launcher uses the Python 3.9+ runner in this repo.
Set `SIBLINGS_ROOT` to override the parent directory. A linked worktree
uses its own checkout and finds peers beside its primary checkout.
Ordinary repo tasks work without siblings.

```sh
./siblings                               # branches, upstream and working tree
./siblings fetch                         # refresh origin refs without pulling
./siblings --changed diff --base         # review local commits and tracked edits
./siblings grep 'sync-check'             # literal search of tracked text
./siblings --repo fund --repo anki run git log -1 --oneline
./siblings check                         # make sync-check across the workspace
./siblings --changed gate --dry-run      # preview verification for changed repos
./siblings --changed gate                # run one gate at a time
```

Use `--repo NAME` before the command to limit scope. Plain `diff` compares
against HEAD. The `--base` and `--changed` options use the merge base with
the local origin/master ref here and origin/main elsewhere. Untracked files
count for selection and appear in status. Git diff omits their contents.
A missing checkout or ref fails visibly. Each repo still gets a turn.
Exit codes are 0 for success, 1 for no grep matches anywhere and 2 for errors.

Review `gate --dry-run` for exact commands. Fund uses `make verify` (CI also
runs pre-commit hooks). Networking uses Docker on macOS. Normal target side
effects apply, including regenerated command mirrors and build outputs.
`run` passes arguments directly in each directory. It can change files.
Preview with `run --dry-run COMMAND ...` and use trusted checkouts only.

## PR artifacts

GitHub Actions automatically refreshes evidence for open same-repository
PRs after PR updates, CI, reviews and Codex comments. The PR artifacts
workflow also reconciles twice an hour and supports manual dispatch.
On each push to `master`, a separate final pass selects only PRs merged into
`master` at that exact commit. It checks the merge and head before writing.
The event relay uses no checkout or token permissions. Only the writer on
`master` publishes reports. It reads check totals, current-commit reviews
and component counts from GitHub, and bounded Jest line and branch coverage
from successful CI artifact names. It never executes PR code or downloads
CI archives. Coverage can be pending when CI skips image-only changes.

For interface changes a synthetic gallery compares three validated hex
colors from `css/style.css` at base and head. Verify actual layout and
interactions separately. Check the SHA on every report. Publication failures
are advisory and do not affect approval or merge checks.

For approved supplemental evidence only, the coordinator can run
`python3 tools/pr_artifacts.py PR SHA --evidence DIR`.
Use the full verified head SHA. Run from a trusted checkout at that commit.
Skip trivial PRs. Enable Pull Request Artifacts in GitHub Feature preview
and install `gh extension install github/gh-pr-artifact` once.
Omit `--evidence DIR` for GitHub check counts alone. Add `--preview` to
validate and print Markdown locally before uploading. Inspect the Artifacts
tab after publishing. Same-name updates replace the current version for
this author. Omitted reports may remain stale. Check the SHA on every report.

Prepare a fresh private directory outside the source tree for each revision.
Write only publication-approved fields to `public.json`. Include actual
local results and measured diff coverage when available. Record independent
findings and their disposition in review rows. Include architecture edges for
complex changes. Omit unused fields. The publisher defines the allowed
labels. Replace these example values with verified results.

```json
{
    "sha": "<full verified SHA>",
    "checks": [
        ["unit", "passed"],
        ["gate", "skipped"]
    ],
    "coverage": 95,
    "review": [
        ["privacy", "resolved", "medium"],
        ["coverage", "residual", "low"]
    ],
    "architecture": [
        ["browser", "loader"],
        ["loader", "gallery"]
    ],
    "visual": {
        "steps": ["load", "navigate", "resize"],
        "before.png": "<sha256>",
        "after.png": "<sha256>",
        "demo.mp4": "<sha256>"
    }
}
```

For visual PRs, capture matching base and head views using synthetic
fixtures from `assets/img/p99/`.
Inspect pixels, metadata and any audio before placing the approved PNG pair
and optional MP4 beside the manifest. Record their SHA-256 digests in hex.
Digests detect changes and cannot establish privacy. Omit unsafe evidence.
Never reuse PR-supplied manifests, private reports, personal photos or raw logs.
Treat artifacts as untrusted data. Publication warnings leave the existing
checks, human visual review and merge policy unchanged.

## Codex approval

When GitHub requires a review, the bot waits for that requirement to be met.
The job withdraws its own approval if the head changes or the verified
summary becomes missing, incomplete or blocking. It leaves human reviews
and approvals from other workflows untouched.

The [approval workflow](../.github/workflows/codex-approval.yml) runs
[the verifier](../tools/codex_approval.py) from the default branch (`master`).
It checks Codex summary comments as they arrive and retries ready, same-repository
PRs targeting that branch on a schedule or manual run. GitHub Actions needs
permission to approve pull requests.

A clean review must match the current commit. Holds, outstanding review
requests, unresolved threads and stale or incomplete reviews block approval.
Dismissing the bot approval prevents another on that commit. Protected paths
can receive a bot review. Required human sign-off, CI, merge and Pages
deployment remain separate.

## Task ledger

Use the `implement-action-items` skill and a dedicated `--state-file` for
each plan. At initialization, `tools/task_harness.py` records the work order
criteria, verification commands and clean tracked paths listed in **Protected**.
A changed plan or protected test blocks further work pending review.

`record-commit` requires a reachable commit with a change in the declared
scope. `reconcile` and `verify-all` recheck that evidence. Fetch missing history
if a shallow clone lacks the parent. Run the actual checks separately and
report what they proved. A skipped order counts as closed and has no test result.

Use `record-failure` for short expected, actual and attempted-fix summaries.
A repeated identical failure or three unsuccessful attempts stops automatic
retries. The coordinator reviews escalated work before recording a verified fix
or documenting an explicit deferral.

Run `python3 -m pytest -q tools/__tests__/test_task_harness.py` for isolated
Git and CLI regression tests.

## `make precommit-fix` hook phases

`precommit-fix` runs the hooks twice: an auto-fix pass
(`pre-commit run --all-files --hook-stage manual || true` — the `|| true`
tolerates Prettier/`eslint --fix` exiting non-zero when they rewrite files),
then `git add -u`, then a **check-only re-run without `|| true`** (with
`SKIP=jest-related`, since the full Jest suite runs immediately after —
without that skip the test hook runs three times per gate). Because the
auto-fixers are idempotent, any failure in the second pass is a real gate
failure and fails the target — so a green `precommit-fix` is trustworthy
again. (Before 2026-10-09 the first pass was the only pass: a `tsc` error in
`js/preloader.js` once exited 0 from `precommit-fix` and then failed the
commit-time hook minutes later.) `make precommit` remains the pure check-only
CI-parity target.

## Dependency-structure gate (`make depcheck`)

`make lint` runs `make depcheck`, which runs dependency-cruiser over `js/` and
`sw.js` with the rules in `.dependency-cruiser.cjs`:

- No circular dependencies (severity: `error`).
- No cross-subproject imports (this repo has only one JS surface, so the rule
  is preventive).
- Production source never imports test files.

This repo has no path aliases (no `jsconfig.json` `paths`, no import map), so
alias resolution is handled by an empty webpack-config stub at
`.dependency-cruiser.webpack.cjs`. If aliases are ever introduced, add them to
that stub — never via `options.tsConfig`, which makes dependency-cruiser look
for a TypeScript <7 compiler and prints a spurious
"missing-typescript-transpiler" warning (this repo uses TypeScript v7).

Vendor code (`js/vendor/`, `*.min.js`) is excluded from the graph, mirroring
`AGENTS.md` non-negotiable #5: third-party code is not ours to police.

The same check also runs as the `dependency-cruiser` pre-commit hook in
`.pre-commit-config.yaml`.

## Design-system gate (`make design-check`)

`make lint` (and therefore `make check` and `make gate`) runs `make design-check`,
which validates `DESIGN.md` via `@google/design.md` (`./node_modules/.bin/designmd lint DESIGN.md`,
falling back to `./scripts/run-npx.sh -y @google/design.md lint DESIGN.md`). It
enforces alpha schema structure, token reference integrity, zero orphaned tokens,
and WCAG contrast across component color pairs.

The same check runs as the path-scoped `design-md-lint` hook (`files: '^DESIGN\.md$'`,
`stages: [pre-commit, manual]`) in `.pre-commit-config.yaml`, so non-`DESIGN.md`
commits skip it while `make precommit-fix` and CI validate `DESIGN.md` whenever
present.

## Documentation-structure gate (`make docs-check`)

`make docs-check` runs `tools/doc_structure.py check`, a stdlib-only audit of
living documentation. It enforces the `docs/*.md` plus `docs/research/**/*.md`
layout, lowercase kebab-case prose filenames, resolvable repo-local Markdown
links, portable citations (no machine-specific `file://` links outside code
examples), and `docs/README.md` coverage when that index exists. Historical
research prose remains readable but is not treated as a live link contract.

The target is wired into `make lint`, `make check`, `make precommit`, and
`make precommit-fix`, so the check runs in both the fast CI-parity path and the
full hook gate. Measured zero violations after converting nine legacy absolute
links to relative links; a broken-link probe fails the gate and `git restore`
returns it to green. `tools/doc_structure.py move` provides a dry-run-by-default
move command that rewrites repo-local references and relative links. Tests live
in `tools/__tests__/test_doc_structure.py`.

## Harness validation gate (`make sync-check`)

`make sync-check` first checks that regenerating `.claude/commands/`,
`.claude/rules/`, and `.claude/settings.json` via `tools/sync_commands.py` is a
no-op (content hash before vs after), then runs `tools/validate_harness.py`
(stdlib-only). The validator checks:

- always-on prompt budget (`AGENTS.md` + `.agents/rules/*.md` ≤ 16,384 UTF-8
  bytes; measured 12,491 bytes on 2026-12-22);
- `.agents/skills/*/SKILL.md` frontmatter (`name` matches directory,
  `description` > 10 chars, non-empty body, `{{args}}` instead of `$ARGUMENTS`);
- `python`/`python3` script and dotted-module references in always-on files and
  canonical skills (globs and `<placeholder>` tokens are skipped);
- `.agents/hooks.json` command-hook schema when present.

The target is wired into `make check`, `make gate`, `make precommit`, and
`make precommit-fix`. Tests live in `tools/__tests__/test_validate_harness.py`.

## Stream-of-consciousness gate (`make thinking-check`)

`make thinking-check` runs `scripts/check-thinking-comments.js`, a deterministic
scan of all git-tracked JS/CSS sources enforcing `AGENTS.md` non-negotiable #9.
It looks for:

1. Thinking-out-loud comments (mid-write interjections, coverage-chasing notes,
   etc.) matched by an anchored regex over comment text.
2. Abandoned test bodies — `it()`/`test()` calls whose callback contains only
   whitespace or comments.

Python scripts (`tools/`, `scripts/sync_commands.py`) are out of scope because
`scripts/check-thinking-comments.js` is stdlib-only Node (Python tests live
under `tools/__tests__/`).

The same script runs as the `thinking-check` pre-commit hook in
`.pre-commit-config.yaml`.

## Markdown box alignment, LaTeX & lint (`make lint-md`)

`make lint-md` runs three checks across repository Markdown:

1. `python3 tools/check_md_boxes.py` verifies closed Unicode box-drawing
   rectangles (`┌─┐ / │ │ / └─┘`) inside fenced code blocks have uniform display
   widths (counting wide CJK characters as 2 cells). Open trees (`├──` / `└──`)
   and unclosed flow diagrams are left untouched.
2. `python3 tools/check_md_latex.py` verifies GitHub Markdown LaTeX formatting:
   standalone `$$` fence lines separated by blank lines (no indented `$$`
   inside lists, no stray/unclosed `$$`), `^{\ast}` instead of `^*` inside math
   spans so CommonMark italic parsing does not strip `*`, and `\mathrm{...}`
   instead of `\operatorname{...}` (disallowed by GitHub MathJax safe mode).
3. `markdownlint-cli2` enforces `.markdownlint.json` (`MD060` is intentionally
   omitted because generated `assets/img/p*/sequence-report.md` files use
   compact pipe tables).

`make markdownlint-fix` (also wired into `make lint-fix` and `make fix`) runs
`python3 tools/check_md_boxes.py --fix`, `python3 tools/check_md_latex.py --fix`,
and `markdownlint-cli2 --fix`. In `.pre-commit-config.yaml`, `md-box-align` and
`md-latex-fix` auto-fix staged `.md` files (with `exclude: ^\.claude/` so
generated commands stay synced from `.agents/skills/`) before `markdownlint-cli2`
runs. Tests live in `tools/__tests__/test_check_md_boxes.py` and
`tools/__tests__/test_check_md_latex.py`.

## Bot PR hygiene gate (`make bot-pr-check`)

`make bot-pr-check` runs `tools/check_bot_pr_hygiene.py`, a deterministic check
over every commit authored by `google-labs-jules[bot]` in
`origin/master..HEAD` (falling back to `master`). It enforces
`AGENTS.md` non-negotiable #10 by failing bot-authored commits that:

- change no files (empty commit),
- touch a file with zero content lines (placeholder/dummy-file pattern),
- delete lines from a test file — bot commits are append-only in tests,
- commit stray bot artifacts (PR-draft files like `pr_body.txt`, scratch/temp
  files, logs (`*.log`), verification-run output (`output.txt`,
  `*_output.txt`)), or
- touch `eslint-suppressions.json` from a non-refactor lane or increase
  suppressions (complexity ratchet violation).

Test paths covered: `tests/` directories, `__tests__/` directories,
`test_*.py`, and `*.test.js`. Human-authored commits are skipped.

CI runs the same check in the "Reject bot PR hygiene violations" step of
`.github/workflows/ci.yml`. The checkout uses `fetch-depth: 0` so the branch
commits are visible behind the merge commit; a shallow checkout would silently
no-op the check. Tests live in `tools/__tests__/test_check_bot_pr_hygiene.py`.

### Jules retirement note

- **Cutoff:** Jules sessions could finish through 2026-11-11; the product is
  read-only until it winds down on 2026-12-31.
- **Final Jules-era revision:** `c6fc301` — the last commit whose tree still
  contained `.jules/` (`architect.md`, `bolt.md`, `janitor.md`, `palette.md`,
  `sentinel.md`, `testpilot.md`, `typist.md`). Recover any of them with
  `git show c6fc301:<path>`.
- **Replacement workflow:** interactive agents (Claude Code, Antigravity, Kimi)
  per `AGENTS.md` and the shared skills in `.agents/skills/`. No persona was
  ported; recreate one only for a concrete recurring workflow.
- **Drain state at cleanup:** no open pull requests (`gh pr list --state open`
  returned none on 2026-11-12).
- **Knowledge migrated:** Sentinel, Janitor, Bolt, and Palette pitfalls →
  `docs/security-and-cleanup-pitfalls.md` and `docs/testing-notes.md`.
  Complexity, typing, and coverage guidance was already covered by `docs/gates.md`
  and `docs/js-typing-strategy.md`; the remaining persona content (dated incidents,
  unattended operating mechanics) stays in Git history.
- **Retained tooling:** `tools/check_bot_pr_hygiene.py` (`make bot-pr-check` / CI
  gate) and `tools/prior_prs.py`. The `bot-pr-rescue` skill was retired on
  2026-11-19 (no open PRs remain); its Dependabot and PR-title lessons moved to
  `gh-action-rescue`. The hygiene gate keys on the `google-labs-jules` author and
  skips every other commit, so it is now inert — reassess it separately.

## Coverage floor and CI coverage report

`make test` runs `jest --coverage`. The whole-suite coverage floor is defined in
`jest.config.cjs`:

| metric     | floor | measured baseline (2026-07-26) |
| ---------- | ----- | ------------------------------ |
| lines      | 87    | ~87.2                          |
| statements | 87    | ~87.3                          |
| functions  | 90    | ~90.3                          |
| branches   | 80    | ~80.9                          |

The floor is a ratchet: raise it as coverage improves; never lower it.

CI runs the full suite via `npm test -- --coverageReporters=json-summary
--coverageReporters=text` (never a bare `npx jest` — that once silently dropped
the coverage report). The `jest-related` pre-commit hook is skipped in CI
(`SKIP=jest-related`) because scoped `--findRelatedTests --coverage` runs print
misleading partial tables and spurious threshold errors.

A "Verify coverage report exists" step fails the build if
`coverage/coverage-summary.json` is missing, guarding against someone removing
`--coverage` from the test command.

## Complexity ratchet

`make lint-js` gates cyclomatic complexity with ESLint's `complexity` rule at a
maximum of 20. Legacy violations are baselined in `eslint-suppressions.json`
(currently empty for this repo: `{}`). Any **new** or worsened violation fails the
gate; any new suppression or count increase in `eslint-suppressions.json` is
blocked by `bot-pr-check`. Only a complexity-reduction refactor (`refactor(...)`
commits) may touch it to prune via `npx eslint --prune-suppressions`.

Never raise the ceiling or hand-edit `eslint-suppressions.json`.

## Mutation testing (non-blocking)

`make mutate-js` runs StrykerJS using `stryker.config.json`. It is
**informational only** and is not part of `make lint`, `make check`,
`make precommit`, or CI. The weekly `.github/workflows/mutation.yml` run uses
`continue-on-error: true`, and `thresholds.break` is `null` in the Stryker
config.

- Scope: `js/**/*.js` and `sw.js`, excluding `js/vendor/**`, `*.min.js`, and
  `js/block-navigation.js`.
- `coverageAnalysis` is `off` because jsdom does not report per-test coverage to
  Stryker; `enableFindRelatedTests` still lets tests kill mutants.
- Incremental results are cached in `reports/stryker-incremental.json`
  (gitignored).

A low kill ratio is a signal to write stronger assertions, never a merge
blocker.
