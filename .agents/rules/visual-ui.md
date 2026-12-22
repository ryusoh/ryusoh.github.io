---
paths:
    - 'css/**'
    - 'p1/**'
    - 'p2/**'
    - 'p3/**'
    - 'p4/**'
    - 'p5/**'
    - 'p6/**'
    - 'about/**'
    - 'index.html'
    - 'DESIGN.md'
    - 'scripts/templates/**'
    - 'scripts/seo.mjs'
    - 'scripts/sync-pages.mjs'
    - 'scripts/build-page.mjs'
---

# Visual, CSS & Portfolio Page Rules

- **Read `DESIGN.md` first** before changing UI, CSS, or visual styling — it defines the void-black hardboiled palette, `Syne` + `Glow Sans SC Extended` typography, `--gallery-block-gap` spacing, breakpoints, and motion conventions. Run `make design-check` to validate tokens and WCAG contrast.
- **Preserve explicit user CSS values:** Keep font size, position, and spacing values the user explicitly set unless asked to change them.
- **Page-scoped changes stay on their page:** Portfolio pages (`p1/`–`p6/`) share `block-navigation`, `ambient`, and `page-transition` — verify changes for one page keep the others intact.
- **Portfolio generation (`docs/page-generation-pipeline.md`):** `p*` galleries are generated from `assets/img/p*/index.md` + `commentary.json` via `scripts/templates/portfolio-shell.html` and `scripts/seo.mjs`. Edit the template or SEO module, then run `make sync-pages` to refresh `p*`, `index.html`, `about/index.html`, `sitemap.xml`, `llms.txt`, and `llms-full.txt`.
- **Layout & attribution invariants:**
    - All pages (including `/about/`) set display and body text in uniform bold `'Syne'` (`700`) with the `'Glow Sans SC Extended'` CJK fallback (`make fonts` after adding new CJK copy); keep artist terminology as **street photographer** (not urban documentary) with positive-only attribution (`Zhuang Liu` / `刘壮` / `劉壯` / `lyeutsaon` at `lyeutsaon.com`) without naming external namesakes or negative disclaimers.
    - `/about/` is an indexable `ProfilePage` (in `sitemap.xml`) linked from the `#main h1 a` brand title on `/` (`index.html`), with no `/about/` links from `p1`–`p6`; qualify `.about-colophon` list and colophon selectors (`.about-colophon .about-series-list`, `.about-colophon .about-channel-list`, `.about-colophon .about-disambiguation`) so `css/style.css` rules cannot add list indentation or collapse margins.
    - `.social-icons-desktop` is fixed at viewport top-right across desktop and mobile with safe-area insets; mobile `#main h1` carries right padding so "Zhuang Liu" clears the dock on narrow screens.
    - All HTML entrypoints (`index.html`, `about/index.html`, `p1/`–`p6/`, and `scripts/templates/portfolio-shell.html`) declare `viewport-fit=cover` in `<meta name="viewport">` (keeping `user-scalable=no` untouched where present) and preload `/assets/fonts/syne-latin.woff2` (`as="font"`, `crossorigin`), enforced by `tools/__tests__/test_mobile_invariants.py`.
    - `--gallery-block-gap` in `:root` (`css/style.css`) controls gallery vertical spacing: keep vertical margins on outer block containers (`.post-content > div[align='center']`, `.image-container`, `article blockquote`, `.post-content p`) and `0` margin on inner `<picture>`/`<img>` so margin collapsing stays uniform under `content-visibility: auto`.
- **Objectivity & PRs:** Unit tests cannot see colour, transparent edges, alignment, canvas/WebGL ambient effects, cursors, animations, or layout. Report objectively verifiable facts (`aria-label`, contrast ratio, DOM attribute, passing test) and leave aesthetic judgment to the human. Open any PR whose payoff is visual as a **draft** stating "visual review required by a human."
