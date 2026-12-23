# `~/dev/networking`

JS + Python; no `.pre-commit-config.yaml`. CI gate:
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
