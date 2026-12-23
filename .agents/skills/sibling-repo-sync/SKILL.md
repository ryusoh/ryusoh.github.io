---
name: sibling-repo-sync
description: Propagate a reusable tooling, gate or shared agent improvement from this repo to the sibling repos (fund, anki, networking) — adapt, don't copy
argument-hint: "[what to sync, e.g. 'the complexity gate' or 'depcheck']"
---

## Choose targets

For manual requests, follow the requested change and scope. For automatic
runs, the originating coordinator evaluates the verified diff once. Ignore
incidental edits, application logic, research, and generated outputs. Stop for
local-only work or an incoming sync. Respect each repo's approval rules.

Before reading any sibling files, identify where the improvement applies.
All three share agent workflows and JS and Python tools. Fund runs a dashboard
and pipeline, Anki builds addons, and networking has no Pages UI. Read only
the matching profiles from the source repo root and check each candidate's
current `AGENTS.md`, `Makefile`, and relevant files. Skip equivalent or
inapplicable implementations. Stop if no targets remain.

- `.agents/skills/sibling-repo-sync/references/fund.md`
- `.agents/skills/sibling-repo-sync/references/anki.md`
- `.agents/skills/sibling-repo-sync/references/networking.md`

## Shared sibling traits vs. repo-specific quirks

- **Command generation:** `ryusoh.github.io`, `anki`, and `networking` generate
  `.claude/commands/` via `tools/sync_commands.py`; `fund` uses
  `~/dev/fund/scripts/sync_commands.py`. All use a naive `content.split("---", 2)`
  parser — omit `---` horizontal rules in skill bodies (`anki` also expects
  single-line `description`/`argument-hint` frontmatter).
- **Fund-only (absent in all other siblings):** `.husky/pre-push`
  fast-forward/deletion guard, `.github/workflows/commit-lint.yml` +
  `~/dev/fund/scripts/agents/check_commit_message.py` (keep commit-title
  guidance generic per target `AGENTS.md`). Jules routines were retired across
  all four repos in November 2026.
- **Lint targets must never include gitignored cache dirs** (`.agents/state/`
  holds sibling-repo sync copies; a gate that globs them lints another repo's
  files — fund's markdownlint went red this way on 2026-12-09). Current
  protections: `fund` — `.markdownlint-cli2.jsonc` `gitignore: true` (CLI2
  ignores `.markdownlintignore`), plus `.agents/state/**` in
  `eslint.config.cjs`/`.stylelintignore`; `ryusoh.github.io` — CLI-glob
  `"#.agents/state/**"`, same eslint ignore, `.agents/state/` in
  `.prettierignore`; `anki` — md tools take `git ls-files` lists, prettier
  uses `--ignore-path .gitignore`, plus `.agents/state/**` in
  `eslint.config.cjs`; `networking` — no md linter, `.prettierignore` covers
  `.agents/state/`. When adding a gate, prefer gitignore-aware targeting or an
  explicit ignore entry for `.agents/state/`.
- Adapt shared skill changes to each selected repo's perspective in the
  original run. Incoming syncs must never initiate another sync.

## Process

Mark assignments as incoming syncs. Delegate one subagent per applicable
sibling to research, edit, and run scoped fast
checks in parallel, **but serialize `npm install` / uncached `npx` calls
(shared `~/.npm` cache lock) and the final full-repo CI-parity gate (one repo
at a time) to avoid cache-lock hangs and CPU oversubscription on the shared
host**. When installing npm devDependencies, pass `--prefer-offline --no-audit
--no-fund` with a bounded timeout. Brief each with:

1. **Reference implementation:** concrete files in `~/dev/ryusoh.github.io`
   carrying the pattern (config, Makefile target, hook, doc).
2. **Adapt to the target:** measure rules/ceilings against the target's own
   structure and `AGENTS.md` — drop decorative rules that match nothing it
   cares about, and enable checks that fit (e.g. `no-cross-page-imports`
   dropped where no `js/pages/` exists; Python import-linter enabled in `anki`
   where real packages exist).
3. **Wire into the real CI gate:** read `.github/workflows`, `Makefile`, and
   `.pre-commit-config.yaml` first so the check runs in the actual CI path.
4. **Baselines and ratchets:** for legacy violations, pair error severity with
   a shrink-only baseline (ESLint bulk suppressions model); zero violations
   ships baseline-free.
5. **Probe protocol:** append a violating probe to a tracked file → confirm
   gate fails → `git restore` → confirm gate passes and `git status` is clean
   (let restore errors surface rather than masking with `|| true`).
6. **Dependency-cruiser alias proof:** wire aliases via a webpack-config stub
   (avoids TS v7's `missing-typescript-transpiler` warning on
   `options.tsConfig`; `enhancedResolveOptions` rejects alias keys). Prove
   resolution by comparing `"N modules, M dependencies"` with and without
   aliases — identical dependency counts and no inflated external-node count.
   Skip stubs when a repo has no aliases.
7. **Python import-linter:** `grimp` lacks PEP 420 namespace-package support,
   so check `__init__.py` and edge visibility first; if invisible, document the
   skip with measurements and unblock criteria. Invoke via the click entry
   point (`python -m importlinter.cli` silently no-ops) and gitignore/delete
   `.grimp_cache/`.
8. **Finish per repo:** iterate with scoped checks, then run the full CI-parity
   gate once at the end sequentially across repos after parallel scoped edits
   finish (for docs-only changes in `networking`, decide whether the 10-min
   container run is warranted first). Format new config files, update
   affected guidance, leave changes uncommitted, and
   report: violation counts, resolution proof, files changed, probe exit codes,
   gate result, and evidenced skip decisions.

## After the sync & resilience

- Update the relevant profile files with any newly discovered drift; keep
  repo-specific docs inside each sibling repo.
- Because each subagent is isolated to its own repo, if a provider error kills
  parallel workers mid-flight, resume each failed worker to audit `git status`
  / `git log` and continue. Any parallel work touching `~/dev/ryusoh.github.io`
  follows `AGENTS.md` "Shared checkout".
