---
name: sibling-repo-sync
description: Propagate a tooling/gate improvement from this repo to the sibling repos (fund, anki, networking) — adapt, don't copy
argument-hint: "[what to sync, e.g. 'the complexity gate' or 'depcheck']"
---

Propagate an improvement from `~/dev/ryusoh.github.io` to the sibling repos
(verify against each repo's current `AGENTS.md` and `Makefile`, as details
drift).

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
- This skill exists in all four repos with perspective flipped to the home
  repo; sync improvements to this skill back to the other three copies.

## Sibling repo profiles

- **`~/dev/fund`** — static vanilla-JS/CSS dashboard + Python data pipeline;
  default branch **`main`**. CI gate: `make precommit-fix` (format + lint +
  JS/Python tests + `.pre-commit-config.yaml` hooks incl. eslint
  `--max-warnings=0`, `make design-check` for `DESIGN.md`); `make verify` adds
  mypy/bandit/sync-check but skips pre-commit hooks, so it is no substitute.
  Import aliases via import map (`@js/*`); `data/` is pipeline-generated
  (regenerate, leave unedited); complexity ratchet via
  `eslint-suppressions.json` + Python `xenon`. PR diff-coverage collects only
  from `js/**/*.js`. Heavy images are CSS `background:` sites (use `image-set()`
  rather than `<picture>`); `sharp` is a devDependency.
  `~/dev/fund/scripts/agents/check_commit_message.py` + `commit-lint.yml` gate
  PR titles (`type(scope): summary`, lower-case scope `[a-z0-9._/-]`,
  ≤ 72 chars) — keep those fund-only when porting back here.
- **`~/dev/anki`** — JS + Python Anki addons; no `.pre-commit-config.yaml`. CI
  gate: `make precommit SKIP=1` (`fmt-check lint typecheck-js quality-py check
sync-check thinking-check bot-pr-check`, with `lint` including `design-check`
  inside `VERIFY_GATE`); `precommit-fix` with `YOLO=1`/`MSG=` runs `git add -A`.
  Aliases via `package.json` `imports` (`#js/*`, `#ui/*`). Addon dirs are real
  Python packages (`__init__.py` present — import-linter works). Has generated
  `data/anki/`, Conventional Commits, and `sharp` devDependency; heavy site
  images are CSS backgrounds (`assets/backgrounds/*`, `mobile_bg.jpg`), while
  addon PNGs ship to desktop. Jest runs under `review_heatmap/tests/`; scoped
  Python tests run from repo root (`conftest.py` mocks `aqt`/`anki`) via
  `make test-py SUITE=<addon>/tests` or `make test-addon ADDON=<dir>`;
  `xenon --max-average A` (`complexity-py`) scans all of `$(PY_ALL)` excluding
  vendored dirs. `tests/test_docs_liquid_guard.py` scans tracked
  `git ls-files "*.md"`, so check untracked `.md` files directly before
  staging. Durable guidance: `AGENTS.md`, `docs/lint-and-quality.md`,
  `docs/gotchas.md`. Leave pre-existing unrelated dead CSS refs untouched.
- **`~/dev/networking`** — JS + Python; no `.pre-commit-config.yaml`. CI gate:
  `make precommit` (on macOS: `make precommit-docker`, because raw-socket tests
  fail on host; host `make test-py`/`lint`/`thinking-check` need
  `PY=/Users/lz/dev/.venv/bin/python3` when system `python3` lacks
  `pytest`/`xenon`). `precommit-docker` exits 0 amid noisy logs — judge by exit
  code; cold path (colima + image build + tests) takes 10+ min, so warm Docker
  early and run once at the end. `Dockerfile.precommit` installs
  `requirements-dev.txt` + `npm ci`. `AGENTS.md` restricts unrequested
  dep/config edits and pins jest v29; covers `adblock/` (no `gov_bypass/`). No
  stylelint (prettier handles CSS) and no GitHub Pages hosting surface.
  `ci.yml` rejects empty PRs. `ship` uses `<primary-branch>`/`<branch_name>`
  placeholders and asks before push. Generated outputs: `coverage/`,
  `adblock/dist/`, `nas_proxy/out/`, `.claude/commands/`, command logs. Delete
  any leftover gitignored `.stryker-tmp/sandbox-*` if Jest complains about
  empty test files.

## Process

Delegate one subagent per sibling repo to research, edit, and run scoped fast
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
   container run is warranted first). Format new config files, update the repo's `AGENTS.md` and gate docs, leave changes uncommitted, and
   report: violation counts, resolution proof, files changed, probe exit codes,
   gate result, and evidenced skip decisions.

## After the sync & resilience

- Update the sibling profiles above with any newly discovered drift; keep
  repo-specific docs inside each sibling repo.
- Because each subagent is isolated to its own repo, if a provider error kills
  parallel workers mid-flight, resume each failed worker to audit `git status`
  / `git log` and continue. Any parallel work touching `~/dev/ryusoh.github.io`
  follows `AGENTS.md` "Shared checkout".
