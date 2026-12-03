# Infinite Systems — Photobook PDF Pipeline

**Status:** living specification
**Entrypoint:** `scripts/book.mjs` · **Makefile:** `make book*` · **Skill:** `.agents/skills/photobook/SKILL.md`

_Infinite Systems_ is compiled from a human-approved YAML state machine (`book/sequence.yaml`) through a deterministic layout IR (`scripts/book/layout.mjs`) and Typst + QPDF renderer (`book/photobook.typ`, `scripts/book/render.mjs`) into `dist/infinite-systems-display.pdf` and `dist/infinite-systems-screen.pdf`.

## Authority boundaries and invariants

1. **Human-approved ledger (`book/sequence.yaml`):** Validated against `book/schema/sequence.schema.json` (`schemaVersion: 1`, `editionId: infinite-systems`). Automation is proposal-only: `plan` and `orchestrate` write proposals under gitignored `.cache/book-runs/`, and only `apply --plan <id>` mutates `book/sequence.yaml` after explicit human sign-off.
2. **Pool gatekeeping (`scripts/book/inventory.mjs`):** Only sequenced photographs referenced in `assets/img/p<N>/index.md` (`DEFAULT_SERIES`: `p1`–`p6`, filterable via `--series`) enter the pool; unsequenced files on disk stay excluded.
3. **Source immutability (`scripts/book/assets.mjs`):** Source JPEGs under `assets/img/p1..p6/` are never modified. Book derivatives are written exclusively under `.cache/book-img/` using a SHA-256 content key of `{sourceSha256, profileId, modality, derivativeRecipe, sharpVersion}`. The cover defaults to `assets/img/book/cover.jpg` (`DEFAULT_COVER_SOURCE`).
4. **Strict modality separation (`constraints.strictModalitySeparation: true`, `constraints.requireCompletePool: true`):** Monochrome (`bw`) and color (`color`) frames never share a spread or movement. `classifyImageModality()` samples a 160 px thumbnail and computes the 95th-percentile per-pixel RGB channel delta (`p95DeltaRgb`):
    - `p95 <= 3`: `pure-bw` (`modality: bw`, `derivativeRecipe: passthrough-or-downsample-2048`)
    - `p95 <= 12`: `tinted-bw` (`modality: bw`, `derivativeRecipe: neutralize-grayscale-2048`)
    - `p95 > 12`: `color` (`modality: color`, `derivativeRecipe: passthrough-or-downsample-2048`)
5. **Movement structure:** `book/schema/sequence.schema.json` allows 1–4 movements (`SYS.01 THRESHOLD`, `SYS.02 KINEMATICS`, `SYS.03 PHANTOM`, `SYS.04 SINGULARITY`). Current `book/sequence.yaml` (revision 5) scopes `constraints.seriesIds` to `['p1', 'p6']` (50 B&W frames across 28 spreads in `SYS.01 THRESHOLD`, with `includeMovementDividers: false`, `includeFolios: false`, and `includeCommentaryAppendix: false`).

## Output profiles, geometry, and typography

Both profiles in `book/profiles/` share a `210 × 260 mm` portrait monograph trim (`0 mm` bleed), `TwoPageRight` page layout, and `UseOutlines` page mode (stamped via `qpdf --update-from-json` in `scripts/book/render.mjs`):

| Profile   | Output artifact                     | `pdfStandard` | Color contract (`color` / `bw`)                                                                |
| --------- | ----------------------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `display` | `dist/infinite-systems-display.pdf` | `a-2b`        | `passthrough-or-downsample-2048-keep-icc-q92` / `passthrough-or-neutralize-grayscale-2048-q92` |
| `screen`  | `dist/infinite-systems-screen.pdf`  | `1.7`         | `srgb-2048-mozjpeg-q82-420` / `device-gray-1ch-2048-mozjpeg-q84`                               |

Shared profile palette tokens (`book/profiles/{display,screen}.json`, `book/photobook.typ`):

- Surfaces: `surfacePlate: #070709`, `surfaceDossier: #111317`, `ruleMuted: #2A2D34`
- Text: `textPrimary: #E6E4DF`, `textSecondary: #D8D5CE`, `textTelemetry: #8A9099`
- Accent: `accentSignal: #CE2323`

Layout vocabulary (`book/schema/sequence.schema.json`, `scripts/book/layout.mjs`):

- **Spread layouts:** `monolith`, `monolith-epigraph`, `asymmetric-diptych`, `symmetric-diptych`, `diagonal-offset`, `phase-divider`.
- **Plate scales (`SCALE_FACTORS`):** `full-bleed` (`1.0`), `inset-82` (`0.82`), `inset-74` (`0.74`), `inset-55` (`0.55`), `inset-40` (`0.40`).
- **Required fonts (`assets/fonts/book/`, verified by `verifyBookFonts()`):** `Syne-Variable.ttf` (or `Syne-{Regular,Bold,ExtraBold}.ttf`), `GlowSansSC-Extended-Regular.otf`, `GlowSansSC-Extended-Bold.otf`, and `JetBrainsMono-Regular.ttf`. Typst runs with `--ignore-system-fonts` and `--creation-timestamp 0`.

## CLI and Makefile interface

Run via `node scripts/book.mjs <subcommand> [options]` or the corresponding `make` target:

| Subcommand    | Make target                 | Key options                                     | Purpose                                                         |
| ------------- | --------------------------- | ----------------------------------------------- | --------------------------------------------------------------- |
| `inventory`   | `make book-inventory`       | `--series <ids>`, `--json`                      | Scan `p1..p6` `index.md` pool and classify `bw` / `color`       |
| `validate`    | `make book-validate`        | `[ledgerPath]`                                  | Validate `book/sequence.yaml` against schema and invariants     |
| `plan`        | `make book-plan`            | `--series <ids>`                                | Read-only diff of inventory vs. `book/sequence.yaml`            |
| `apply`       | `make book-apply PLAN=<id>` | `--plan <id>`                                   | Apply an approved plan from `.cache/book-runs/`                 |
| `orchestrate` | `make book-orchestrate`     | `--series <ids>`, `--pictures-only`/`--no-text` | Generate seeded candidate proposals in `.cache/book-runs/`      |
| `layout`      | _(via `render`)_            | `[display\|screen]`                             | Compile approved ledger + profile into canonical layout IR      |
| `render`      | `make book`                 | `--profile <display\|screen>`                   | Build derivatives, compile Typst PDF, stamp QPDF catalog        |
| `preview`     | `make book-preview`         | —                                               | Launch two-tier live preview and exact-PDF review service       |
| `proof`       | `make book-proof`           | `--dpi <n>`                                     | Rasterize PDF spreads and inspect via Poppler (`pdftoppm`/QPDF) |
| `preflight`   | `make book-preflight`       | —                                               | Run contrast, schema, font, PPI, and PDF catalog gates          |
| `repro`       | `make book-repro`           | —                                               | Verify identical `layoutHash` and `pdfSha256` across two builds |

## Preflight and reproducibility gates (`scripts/book/preflight.mjs`)

- **Contrast (`checkContrastTokens`):** All three text tokens (`textPrimary`, `textSecondary`, `textTelemetry`) must reach WCAG 2.1 AA (`>= 4.5:1`) on both `surfacePlate` and `surfaceDossier`.
- **Ledger & fonts:** `validateLedgerObject()` must pass on `book/sequence.yaml` and `verifyBookFonts()` must find all required font files in `assets/fonts/book/`.
- **Effective PPI (`checkMinPpi`):** Plates `< 100` effective PPI fail preflight; `100–149` PPI emit a legacy-asset warning.
- **PDF integrity (`checkBuiltPdfs`):** Any existing `dist/infinite-systems-{display,screen}.pdf` must pass `checkPdfCatalogStructure()` (`%PDF-1.x`, `/PageLayout /TwoPageRight`, `/PageMode /UseOutlines`) and `qpdf --check`.
- **Reproducibility (`repro`):** Builds the `display` profile twice in clean `.cache/book-runs/repro-sandbox` directories and asserts matching `layoutHash` and `pdfSha256`.

## Historical research and audits

Point-in-time photobook research, visual design critiques, and Magnum benchmark reviews are archived under `docs/research/`:

- [`research/photobook-ebook-research.md`](research/photobook-ebook-research.md) — Initial architecture research and completed work orders (precedes the `210 × 260 mm` portrait monograph migration).
- [`research/photobook-visual-design-research.md`](research/photobook-visual-design-research.md) — 2026-11-17 forensic visual critique of `book/photobook.typ` and IR engineering work orders.
- [`research/photobook-magnum-research.md`](research/photobook-magnum-research.md) — 2026-11-17 benchmark editorial review and maquette comparison protocol.
