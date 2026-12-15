---
paths:
    - 'js/**'
    - 'sw.js'
    - 'tests/js/**'
    - 'jsconfig.json'
    - 'eslint.config.cjs'
    - 'jest.config.cjs'
---

# Frontend JS & Testing Rules

- **ESLint & complexity:** `make lint-js` caps ESLint `complexity` at 20 (`eslint-suppressions.json` is frozen at `{}`). Keep third-party/minified code untouched (`js/vendor/`, `*.min.js`).
- **Strict JS typing (`docs/js-typing-strategy.md`):** `make type` runs `./scripts/run-npx.sh tsc -p jsconfig.json` on the whitelisted `include` set; files outside it are unchecked.
- **Dependencies & mutation:** `make depcheck` enforces no circular imports (`.dependency-cruiser.cjs`). `make mutate-js` (StrykerJS) is informational only and not part of any gate.
- **Testing gotchas (`docs/testing-notes.md`):** Jest runs silent (`console.log` prints nothing), `window.location` is non-configurable in jsdom, throwing getters are silently bypassed, and `vm`-context timers behave differently. Before adding tests to a large suite, grep for the function/branch first — helpers like `loadInstrumentedScript()` often already handle jsdom seams.
- **Hermetic gallery & acceptance tests:** Assert gallery tests against synthetic fixture `assets/img/p99/` or ephemeral `p98`, never production galleries `p1`–`p6`. Write scratch tests to `tests/js/_*.test.js` and sequence scratch to `tests/fixtures/sequence-scratch/` (both gitignored). `tests/js/acceptance/**` tests public surfaces (real events in, observable effects out, no internal hooks or source rewriting).
- **Coverage floor:** `make test` runs `jest --coverage` against the whole-suite floor in `jest.config.cjs`. Behaviour changes ship a test that fails before and passes after.
