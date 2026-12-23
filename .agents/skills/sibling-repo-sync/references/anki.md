# `~/dev/anki`

JS + Python Anki addons; no `.pre-commit-config.yaml`. CI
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
