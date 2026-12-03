---
name: consolidate-docs
description: Audit and consolidate repo Markdown docs — extract concise living specs under docs/, archive point-in-time findings and action items to docs/research/, update cross-references and build ignores, and verify gates. Use when docs feel scattered, duplicated, or drifted from live code.
argument-hint: "[optional scope, e.g. 'photobook' or 'all']"
---

# Consolidate Docs (`/consolidate-docs`)

Keep `docs/` crisp under a two-tier documentation structure:

- **`docs/` (top-level):** Lean living specs, runbooks, and conventions (e.g.
  `gates.md`, `page-generation-pipeline.md`, `archive-protocol.md`,
  `js-typing-strategy.md`).
- **`docs/research/`:** Point-in-time `*-research.md` findings, superseded
  designs, and completed `*-action-items.md` history (create `docs/research/`
  when first archiving).

Optional scope from user: `{{args}}`.

## 1. Fast single-pass inventory

Run one in-memory Python scan over `git ls-files` instead of spawning per-file
`git grep` loops (keeps the audit `<1s`):

```bash
python3 -c '
import glob, os, subprocess
paths = sorted(glob.glob("docs/*.md") + glob.glob("docs/research/*.md"))
tracked = subprocess.run(["git", "ls-files"], capture_output=True, text=True).stdout.splitlines()
corpus = {}
for t in tracked:
    if t.endswith((".md", ".py", ".js", ".mjs", ".yml", ".yaml", ".json", "Makefile", ".prettierignore")):
        try:
            with open(t, errors="ignore") as f:
                corpus[t] = f.read()
        except OSError:
            pass
for p in paths:
    with open(p) as f:
        lines = f.readlines()
    title = next((l.strip() for l in lines if l.startswith("#")), "")
    meta = [l.strip() for l in lines[:18] if any(k in l.lower() for k in ["status", "superseded", "moved", "date:", "working doc", "findings", "executed", "in-progress", "canonical"])]
    bn = os.path.basename(p)
    refs = [t for t, txt in corpus.items() if t != p and bn in txt]
    print(f"{p:56} | {os.path.getsize(p)//1024:3d}KB | {len(refs):2d} refs | {title[:60]}")
    if meta:
        print(f"    META: {meta[0][:100]}")
'
```

If `{{args}}` narrows the scope, focus on the matching cluster; otherwise audit
all top-level `docs/*.md` files.

## 2. Classify into the two-tier architecture

1. **Keep at top-level `docs/`:** Focused living specs, operational runbooks,
   and active in-progress designs.
2. **Extract / refresh a living spec:** When live behavior is split across
   research drafts and completed action-item docs, write or update one concise
   canonical spec under `docs/` (`<topic>.md`). **Always verify live CLI flags,
   exported symbols, and CSS/JS selectors directly against source code
   (`scripts/`, `tools/`, `js/`, `Makefile`, `DESIGN.md`)** rather than copying
   draft prose.
3. **Archive to `docs/research/`:** Point-in-time `*-research.md` investigations,
   superseded designs, and completed `*-action-items.md` docs. Add a 2–3 line
   blockquote right below the `#` title linking to the canonical `../<spec>.md`.
4. **Retire (delete):** Shipped scratchpads marked deletable and redundant
   wrappers, after folding any durable invariants into a canonical spec or skill.

Present the classification table and confirm with the user before moving or
deleting files unless they already asked to execute directly.

## 3. Move, rewrite, and update every reference

- Use plain `mv` and `rm` (not `git mv` / `git rm`) when leaving changes unstaged
  for user review.
- Grep repo-wide for every moved or deleted filename (`git grep -n -E '<pat>'`),
  explicitly checking:
    - Build and lint configs (`.prettierignore`, `Makefile`, `.github/workflows/`)
    - Agent & design docs (`AGENTS.md`, `DESIGN.md`, `.agents/skills/*/SKILL.md`)
    - Active top-level `docs/*.md` and `tests/js/doc-tool-references.test.js`
- Run `/Users/lz/dev/.venv/bin/python3 tools/sync_commands.py` after any edit
  under `.agents/skills/` so `.claude/commands/` stays fresh.

## 4. Format and verify gates

- Format **only** created/edited Markdown files (never pass `.prettierignore`
  exclusions to Prettier):
    - `/Users/lz/dev/.venv/bin/python3 tools/check_md_boxes.py --fix <files>`
    - `/Users/lz/dev/.venv/bin/python3 tools/check_md_latex.py --fix <files>`
      (keep inline `$...$` math outside `**bold**` spans)
    - `./scripts/run-npx.sh prettier --write <files>`
    - `./scripts/run-npx.sh markdownlint-cli2 --fix <files>`
- Run targeted checks first:
    - `make sync-check`
    - `make design-check` (if `DESIGN.md` changed)
    - `/Users/lz/dev/.venv/bin/pytest tools/__tests__/test_skills.py -q`
- Run the repo gate solo: `make gate` (never run `make precommit-fix` on a
  partially dirty tree because it runs `git add -u`).
- Check `git status --short` and list every added, modified, and deleted file
  before asking the user for commit acknowledgement.
