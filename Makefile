.PHONY: help hooks precommit precommit-fix gate update-hooks fmt-check fmt lint lint-js lint-css lint-md markdownlint-fix depcheck design-check docs-check lint-fix type check fix test mutate-js sync-check sync-pages sync-pages-check thinking-check bot-pr-check images thumbhashes assets page extract ledger-sync ledger-stats ledger-longitudinal ledger-montage ledger-critique gaze-models fonts sync-mirror mirror-check china-probe book-inventory book-validate book-plan book-apply book-orchestrate book book-preview book-proof book-preflight book-repro prune-sync-caches

NPX ?= ./scripts/run-npx.sh
PRETTIER_CACHE := --cache --cache-location node_modules/.cache/prettiercache
STYLELINT_CACHE := --cache --cache-location node_modules/.cache/stylelintcache

help:
	@echo "Targets:"
	@echo "  hooks         Install pre-commit git hooks (if available)"
	@echo "  precommit     Run pre-commit on all files"
	@echo "  precommit-fix Run pre-commit auto-fixes on all files"
	@echo "  gate          CI parity: check + test, no auto-fix/stage"
	@echo "  update-hooks  pre-commit autoupdate for hook repos"
	@echo "  fmt-check     Run Prettier in check mode"
	@echo "  fmt           Apply Prettier formatting"
	@echo "  lint          Run JS/CSS/MD lint (ESLint/Stylelint/markdownlint/box-align/latex-fix) + depcheck + design-check + docs-check"
	@echo "  design-check  Validate DESIGN.md tokens and WCAG contrast"
	@echo "  docs-check    Validate documentation structure, naming, and links"
	@echo "  lint-fix      Apply ESLint/Stylelint/Markdown auto-fixes"
	@echo "  markdownlint-fix Auto-fix Markdown Unicode boxes, LaTeX, and lint rules"
	@echo "  type          JS strict type check (tsc --checkJs on whitelist)"
	@echo "  thinking-check Stream-of-consciousness scan (comments, abandoned tests)"
	@echo "  bot-pr-check  Bot commit hygiene (empty commits, placeholder files, test deletions)"
	@echo "  sync-pages    Synchronize portfolio pages with portfolio-shell.html template"
	@echo "  sync-pages-check Check portfolio pages are in sync with shell template"
	@echo "  check         Run fmt-check + lint + type + sync-check + sync-pages-check"
	@echo "  fix           Run fmt + lint-fix + sync-pages"
	@echo "  test          Run the full Jest suite with a coverage report"
	@echo "  mutate-js     StrykerJS mutation run (non-blocking; not in any gate)"
	@echo "  images        Batch build multi-tier AVIF and WebP responsive gallery images"
	@echo "  thumbhashes   Batch generate 28-char ThumbHash placeholders for gallery images"
	@echo "  assets        Run images + thumbhashes generation pipeline"
	@echo "  page          Build/generate a portfolio page (e.g. make page ID=p5)"
	@echo "  ledger-sync   Ledger a card/photo folder into per-day contact sheets (make ledger-sync DIR=<dir>)"
	@echo "  ledger-stats  Contact-sheet funnel table (make ledger-stats [YEAR=2026])"
	@echo "  ledger-longitudinal Monthly longitudinal report (make ledger-longitudinal [YEAR=2026])"
	@echo "  ledger-montage Tile a sheet's thumbs into critique grid pages (make ledger-montage SLUG=<day>)"
	@echo "  ledger-critique Run the critic on a sheet (make ledger-critique SLUG=<day> [VERDICTS=<file.json>])"
	@echo "  gaze-models   Download ONNX face models and verify checksums via MODELS.lock"
	@echo "  fonts         Extract CJK characters and generate subsetted WOFF2 webfont"
	@echo "  book          Compile approved Infinite Systems PDF editions (display + screen)"
	@echo "  book-plan     Plan pool additions/deletions against book/sequence.yaml"
	@echo "  book-preview  Launch two-tier live preview and exact-PDF review server"

hooks:
	@if [ ! -f .pre-commit-config.yaml ]; then \
		echo "No .pre-commit-config.yaml; skipping pre-commit hook installation."; \
		exit 0; \
	fi
	@if git config --get core.hooksPath >/dev/null 2>&1; then \
		echo "Note: core.hooksPath is set; skipping pre-commit hook installation."; \
	else \
		PC_HOOK=$$(git rev-parse --git-path hooks/pre-commit 2>/dev/null); \
		if [ -f "$$PC_HOOK" ] && grep -q 'pre-commit' "$$PC_HOOK"; then \
			true; \
		else \
			python3 -m pre_commit install || true; \
		fi; \
	fi

# Resolve pre-commit lazily so non-hook targets skip two subprocess probes.
# Empty when neither exists — the precommit targets below fail loudly in that
# case instead of silently skipping every hook.
PRECOMMIT = $(shell command -v pre-commit 2>/dev/null || (python3 -m pre_commit --version >/dev/null 2>&1 && echo "python3 -m pre_commit"))

precommit: hooks sync-check bot-pr-check docs-check
	@if [ -f .pre-commit-config.yaml ]; then \
		PC="$(PRECOMMIT)"; \
		if [ -z "$$PC" ]; then \
			echo "ERROR: pre-commit is not installed (e.g. brew install pre-commit or pip install pre-commit)."; \
			exit 1; \
		fi; \
		PRE_COMMIT_NO_CONCURRENCY=1 SKIP="$${SKIP:+$${SKIP},}jest-related" $$PC run --all-files --show-diff-on-failure && npm test; \
	else \
		echo "No .pre-commit-config.yaml; skipping pre-commit."; \
	fi

precommit-fix: hooks sync-check bot-pr-check docs-check
	@if [ -f .pre-commit-config.yaml ]; then \
		PC="$(PRECOMMIT)"; \
		if [ -z "$$PC" ]; then \
			echo "ERROR: pre-commit is not installed (e.g. brew install pre-commit or pip install pre-commit)."; \
			exit 1; \
		fi; \
		echo "Running pre-commit auto-fixes (jest-related skipped — npm test below runs the full suite)..."; \
		RC1=0; \
		PRE_COMMIT_NO_CONCURRENCY=1 SKIP="$${SKIP:+$${SKIP},}jest-related" $$PC run --all-files --hook-stage manual || RC1=$$?; \
		if [ "$$RC1" -ne 0 ]; then \
			echo "Staging auto-fixed files..."; \
			git add -u && \
			echo "Re-running hooks check-only (auto-fixers are idempotent, so any failure here is real)..." && \
			PRE_COMMIT_NO_CONCURRENCY=1 SKIP="$${SKIP:+$${SKIP},}jest-related" $$PC run --all-files --hook-stage manual || exit $$?; \
		fi; \
		echo "Running full Jest suite + coverage floor ratchet (CI parity)..."; \
		npm test; \
	else \
		echo "No .pre-commit-config.yaml; skipping pre-commit fix."; \
	fi

# CI parity without auto-fixes or `git add -u`. Faster iteration than
# precommit-fix because it skips the pre-commit hooks (including the slow
# jest-related pass) and does not stage anything. Use this while editing;
# run precommit-fix once before opening a PR.
gate: check test
	@python3 -m unittest discover -s tools/__tests__ -p test_siblings.py

# .claude/commands/ is generated from .agents/skills/ (the canonical source) by
# tools/sync_commands.py. Fail if regeneration is not a no-op (content hash of
# the tree before vs after), then validate the harness tree (always-on byte
# budget, skill contracts, script refs, and .agents/hooks.json schema).
sync-check:
	@before=$$(find .claude/commands .claude/rules .claude/settings.json -type f 2>/dev/null | LC_ALL=C sort | xargs shasum | shasum | cut -d' ' -f1); \
	python3 tools/sync_commands.py >/dev/null; \
	after=$$(find .claude/commands .claude/rules .claude/settings.json -type f 2>/dev/null | LC_ALL=C sort | xargs shasum | shasum | cut -d' ' -f1); \
	if [ "$$before" = "$$after" ]; then \
		echo "sync-check: .claude/commands, .claude/rules, and .claude/settings.json are up to date"; \
	else \
		echo "sync-check FAIL: generated .claude/ files were stale and have been regenerated — commit the updated files (python3 tools/sync_commands.py)."; \
		exit 1; \
	fi
	@python3 tools/validate_harness.py

update-hooks:
	@python3 -m pre_commit autoupdate --repo https://github.com/pre-commit/pre-commit-hooks || true

# --- Developer convenience (CI parity without committing) ---
fmt-check:
	@$(NPX) prettier -c $(PRETTIER_CACHE) . --config .prettierrc.cjs --ignore-path .prettierignore

fmt:
	@$(NPX) prettier -w $(PRETTIER_CACHE) . --config .prettierrc.cjs --ignore-path .prettierignore

lint-js:
	@$(NPX) eslint . --config eslint.config.cjs --max-warnings=0 --no-warn-ignored

lint-css:
	@$(NPX) stylelint "**/*.css" $(STYLELINT_CACHE) --config .stylelintrc.cjs --max-warnings=0 --formatter=unix

lint-md:
	@python3 tools/check_md_boxes.py
	@python3 tools/check_md_latex.py
	@$(NPX) -y markdownlint-cli2@0.22.0 --config .markdownlint.json "**/*.md" "#node_modules/**" "#**/node_modules/**" "#venv/**" "#.venv/**" "#.claude/**" "#.gemini/**" "#.qwen/**" "#.stryker-tmp/**" "#reports/**" "#.agents/state/**" "#contact-sheets/**" "#contact-sheet-ledger/**" "#.cache/**"

lint: lint-js lint-css lint-md depcheck design-check docs-check

design-check:
	@# Validate DESIGN.md structure, token references, and WCAG contrast.
	@if [ -x ./node_modules/.bin/designmd ]; then \
		./node_modules/.bin/designmd lint DESIGN.md; \
	else \
		$(NPX) -y @google/design.md lint DESIGN.md; \
	fi

# Documentation-structure gate: two-tier docs layout, kebab-case prose names,
# portable repo-local links, and docs/README.md coverage when the index exists.
docs-check:
	@python3 tools/doc_structure.py check

# Dependency-structure gate: no circular imports. Rules: .dependency-cruiser.cjs
# (alias-resolution stub: .dependency-cruiser.webpack.cjs — see its header for
# why it's a webpack stub and not options.tsConfig).
depcheck:
	@$(NPX) dependency-cruiser js sw.js --config .dependency-cruiser.cjs

# JS strict type check (tsc --checkJs on whitelist; blocking — see
# docs/js-typing-strategy.md). The whitelist starts small and grows
# incrementally, so this never fails on unannotated files outside it.
type:
	@$(NPX) tsc -p jsconfig.json

# Stream-of-consciousness gate (AGENTS.md non-negotiable #9): deterministic
# scan of all tracked JS/CSS for thinking-out-loud comments and abandoned
# it()/test() bodies. Also a blocking pre-commit hook (same script).
thinking-check:
	@node scripts/check-thinking-comments.js

# Bot PR hygiene gate (AGENTS.md non-negotiable #10): deterministic check that
# every bot-authored commit in origin/master..HEAD is real — no empty
# commits, no zero-content placeholder files, no deletions in test files (bot
# commits are append-only in tests), no stray artifacts (pr_body.txt, *.log,
# *_output.txt, scratch files),
# and no complexity ratchet violations in eslint-suppressions.json.
# Human commits are skipped. Implementation: tools/check_bot_pr_hygiene.py.
# CI runs the same check via the "Reject bot PR hygiene violations" step in
# .github/workflows/ci.yml.
bot-pr-check:
	@python3 tools/check_bot_pr_hygiene.py

sync-pages:
	@node scripts/sync-pages.mjs

sync-pages-check:
	@node scripts/sync-pages.mjs --check

check: fmt-check lint type sync-check sync-pages-check thinking-check bot-pr-check

lint-fix:
	@$(NPX) eslint . --config eslint.config.cjs --fix --max-warnings=0 --no-warn-ignored || true
	@$(NPX) stylelint "**/*.css" $(STYLELINT_CACHE) --config .stylelintrc.cjs --fix --max-warnings=0 || true
	@$(MAKE) markdownlint-fix

markdownlint-fix:
	@python3 tools/check_md_boxes.py --fix
	@python3 tools/check_md_latex.py --fix
	@$(NPX) -y markdownlint-cli2@0.22.0 --fix --config .markdownlint.json "**/*.md" "#node_modules/**" "#**/node_modules/**" "#venv/**" "#.venv/**" "#.claude/**" "#.gemini/**" "#.qwen/**" "#.stryker-tmp/**" "#reports/**" "#.agents/state/**" "#contact-sheets/**" "#contact-sheet-ledger/**" "#.cache/**" || true

fix: fmt lint-fix sync-pages

# Mutation testing (NON-BLOCKING — not part of lint/check/precommit).
# coverageAnalysis is "off" because the repo's jsdom testEnvironment does not
# report per-test coverage to Stryker; tests still kill mutants via
# enableFindRelatedTests. Incremental results cache in reports/ (gitignored).
# js/block-navigation.js is excluded from the default mutate scope: its
# white-box tests rewrite the source text (injecting internals into the
# `testing` export), which Stryker's instrumented sandbox copies break —
# 8 dry-run failures of the form "testing.<fn> is not a function".
# Scope a smoke run with: npx stryker run --mutate js/<file>.js
mutate-js:
	@$(NPX) stryker run

# Full Jest suite + coverage report (fund-style on-demand check).
test:
	@$(NPX) jest --coverage

# Responsive image generation & ThumbHash pipeline
images:
	@node scripts/build-images.mjs

thumbhashes:
	@node scripts/generate-thumbhashes.mjs

assets: images thumbhashes

# Upload derived image tiers to the OSS fallback mirror (docs/china-image-mirror-plan.md)
sync-mirror:
	@./scripts/sync-mirror.sh

# Probe live fallback markup, CSP, mirror 200/403/404, and byte-size parity
mirror-check:
	@./scripts/check-mirror.sh

# Probe Mainland China DNS (AliDNS ECH check) + HTTPS reachability via Globalping
china-probe:
	@node scripts/probe-china.mjs $(ARGS)

# Build a single portfolio page from markdown (supports `make page p5` or `make page ID=p5`)
ifeq (page,$(firstword $(MAKECMDGOALS)))
  PAGE_ARGS := $(wordlist 2,$(words $(MAKECMDGOALS)),$(MAKECMDGOALS))
  .PHONY: $(PAGE_ARGS)
  $(eval $(PAGE_ARGS):;@true)
endif

page:
	@node scripts/build-page.mjs $(if $(ID),$(ID),$(PAGE_ARGS))

# Extract markdown from an existing portfolio HTML page (supports `make extract p5` or `make extract ID=p5`)
ifeq (extract,$(firstword $(MAKECMDGOALS)))
  EXTRACT_ARGS := $(wordlist 2,$(words $(MAKECMDGOALS)),$(MAKECMDGOALS))
  .PHONY: $(EXTRACT_ARGS)
  $(eval $(EXTRACT_ARGS):;@true)
endif

extract:
	@node scripts/extract-page-markdown.mjs $(if $(ID),$(ID),$(EXTRACT_ARGS))

# Contact-sheet ledger (private practice tooling; docs/contact-sheet-ledger-design.md).
# Variable-passing idiom, same as make page ID=pN. Dash-flag and free-text forms
# (--note, --reason) call the CLI directly: node scripts/contact-sheet.mjs --help
ledger-sync:
	@node scripts/contact-sheet.mjs --sync "$(DIR)"

ledger-stats:
	@node scripts/contact-sheet.mjs --stats $(if $(YEAR),--year $(YEAR),)

ledger-longitudinal:
	@node scripts/contact-sheet.mjs --longitudinal $(if $(YEAR),--year $(YEAR),)

ledger-montage:
	@node scripts/contact-sheet.mjs --montage "$(SLUG)"

ledger-critique:
	@node scripts/contact-sheet.mjs --critique "$(SLUG)" $(if $(VERDICTS),--verdicts "$(VERDICTS)",)

# Download ONNX face models and verify checksums via MODELS.lock
gaze-models:
	@mkdir -p .agents/skills/sequence/models
	@while read -r sha file url; do \
		[ -z "$$sha" ] && continue; \
		echo "Downloading $$file..."; \
		curl -fL "$$url" -o ".agents/skills/sequence/models/$$file"; \
	done < .agents/skills/sequence/models/MODELS.lock
	@awk '{print $$1 "  " $$2}' .agents/skills/sequence/models/MODELS.lock | (cd .agents/skills/sequence/models && shasum -a 256 -c)

# Character extraction and WOFF2 font subsetting
fonts:
	@PY="python3"; \
	if ! $$PY -c "import fontTools" 2>/dev/null; then \
		if command -v pyftsubset >/dev/null 2>&1; then \
			PY=$$(sed -n '1s/^#!//p' "$$(command -v pyftsubset)"); \
		fi; \
	fi; \
	"$$PY" tools/subset_fonts.py

# Photobook eBook pipeline (docs/photobook.md)
book-inventory:
	@node scripts/book.mjs inventory

book-validate:
	@node scripts/book.mjs validate

book-plan:
	@node scripts/book.mjs plan

book-apply:
	@node scripts/book.mjs apply --plan "$(PLAN)"

book-orchestrate:
	@node scripts/book.mjs orchestrate

book:
	@node scripts/book.mjs render

book-preview:
	@node scripts/book.mjs preview

book-proof:
	@node scripts/book.mjs proof

book-preflight:
	@node scripts/book.mjs preflight

book-repro:
	@node scripts/book.mjs repro

# Prune stale sibling-repo sync staging dirs under .agents/state/
# (docs/gates.md hazard: gitignored copies accumulate across sync sessions).
prune-sync-caches:
	@python3 tools/prune_sync_caches.py prune
