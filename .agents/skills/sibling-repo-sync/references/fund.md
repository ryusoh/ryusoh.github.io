# `~/dev/fund`

Static vanilla-JS/CSS dashboard + Python data pipeline;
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
