---
version: alpha
name: Zhuang Liu Photography Portfolio
description: Hardboiled, void-black street and urban documentary photography portfolio with expressive Syne + Glow Sans SC typography, frosted navigation docks, animated film grain, and zero decorative chrome.
colors:
    primary: '#ce2323'
    secondary: '#a7dfe4'
    neutral: '#aaaaaa'
    surface: '#000000'
    on-surface: '#f2f2f2'
    on-surface-pure: '#ffffff'
    surface-elevated: '#181818'
    surface-badge: '#1e1e1e'
    surface-dock: '#323232'
typography:
    display-brand:
        fontFamily: 'Syne'
        fontSize: 40px
        fontWeight: 700
        lineHeight: 1
    headline-lg:
        fontFamily: 'Syne'
        fontSize: 35px
        fontWeight: 700
        lineHeight: 1.2
        letterSpacing: 0.08em
    nav-link:
        fontFamily: 'Syne'
        fontSize: 24px
        fontWeight: 700
        lineHeight: 1.25
        letterSpacing: 0.08em
    nav-category:
        fontFamily: 'Syne'
        fontSize: 19px
        fontWeight: 700
        lineHeight: 1.25
        letterSpacing: 0.1em
    body-gallery:
        fontFamily: 'Syne'
        fontSize: 22px
        fontWeight: 700
        lineHeight: 1.6
        letterSpacing: 0.05em
    quote-body:
        fontFamily: 'Syne'
        fontSize: 20px
        fontWeight: 700
        lineHeight: 1.65
        letterSpacing: 0.05em
    body-colophon:
        fontFamily: 'Syne'
        fontSize: 16px
        fontWeight: 700
        lineHeight: 1.75
        letterSpacing: 0.05em
    section-label:
        fontFamily: 'Syne'
        fontSize: 13px
        fontWeight: 700
        lineHeight: 1.4
        letterSpacing: 0.18em
    meta-sm:
        fontFamily: 'Syne'
        fontSize: 12px
        fontWeight: 600
        lineHeight: 1.4
        letterSpacing: 0.05em
spacing:
    dock-pad: 3px
    xs: 4px
    gallery-block-gap: 10px
    md: 16px
    lg: 20px
    blockquote-y: 24px
    blockquote-x: 28px
    mobile-banner-height: 30px
    carousel-width: 170px
    nav-dock-width: 320px
    breakpoint-mobile-nav: 450px
    colophon-max-width: 720px
    gallery-max-width: 750px
    breakpoint-tablet: 768px
    breakpoint-ambient: 1024px
rounded:
    none: 0px
    xs: 2px
    sm: 3px
    md: 4px
    lg: 6px
    full: 9999px
components:
    nav-dock:
        backgroundColor: '{colors.surface}'
        textColor: '{colors.on-surface}'
        typography: '{typography.nav-link}'
        padding: '{spacing.lg}'
    nav-category:
        backgroundColor: '{colors.surface}'
        textColor: '{colors.neutral}'
        typography: '{typography.nav-category}'
    social-dock:
        backgroundColor: '{colors.surface-dock}'
        textColor: '{colors.on-surface-pure}'
        typography: '{typography.meta-sm}'
        rounded: '{rounded.lg}'
        padding: '{spacing.dock-pad}'
    gallery-blockquote:
        backgroundColor: '{colors.surface-elevated}'
        textColor: '{colors.on-surface}'
        typography: '{typography.quote-body}'
        rounded: '{rounded.md}'
        padding: '{spacing.blockquote-y}'
    photo-credit:
        backgroundColor: '{colors.surface-badge}'
        textColor: '{colors.on-surface}'
        typography: '{typography.meta-sm}'
        rounded: '{rounded.none}'
        padding: '{spacing.xs}'
    colophon-body:
        backgroundColor: '{colors.surface}'
        textColor: '{colors.on-surface}'
        typography: '{typography.body-colophon}'
    dark-link:
        backgroundColor: '{colors.surface}'
        textColor: '{colors.secondary}'
        typography: '{typography.body-colophon}'
---

# Zhuang Liu Photography Portfolio Design System

## Overview

This repository (`ryusoh.github.io` / `lyeutsaon.com`) is a static, vanilla-JS/CSS street and urban documentary photography portfolio served by GitHub Pages (no framework, no bundler, plain `<script>` tags). It ships three visual surfaces:

- **`/` (`index.html`, `css/main_style.css`):** Full-viewport photographic backdrop (`#mimida` with AVIF/WebP/JPEG `image-set()` and ThumbHash blur-up), hover-revealed left-rail navigation dock (`#cont`), desktop hover thumbnail carousel (`#hover-carousel`), top-right floating social dock, and desktop ambient canvas.
- **`/p1/`–`/p6/` (`scripts/templates/portfolio-shell.html`, `css/style.css`, `css/header.css`):** Single-column `750px` photography galleries with centralized vertical spacing (`--gallery-block-gap`), responsive `<picture>` stacks, frosted `.photo-credit` badges, blockquotes, Lenis smooth scroll, and scroll-reveal footer.
- **`/about/` (`about/index.html`, `css/style.css`, `css/header.css`, `css/about.css`):** `720px` editorial colophon with uppercase section labels, hairline-separated series index, and underlined links.

The aesthetic register is **hardboiled dark-gallery**: pure void-black `#000000` canvas, off-white `#f2f2f2` ink, safelight crimson `#ce2323` accents, wide `Syne` + `Glow Sans SC Extended` typography, subtle animated film grain, hidden scrollbars, and zero ornamental cards so photographs dominate every viewport.

## Colors

Semantic color tokens are defined in `:root` in both `css/style.css` and `css/main_style.css` (keep both blocks synchronized):

- **Canvas (`#000000`, `--bg-color`):** Pure black background across `html`, `body`, and `<meta name="theme-color">`, eliminating distraction around dark-toned street frames.
- **Primary Ink (`#f2f2f2`, `--text-color`, `--text-color-rgb: 242, 242, 242`):** Off-white default copy and navigation links (`#ffffff` reserved for `#main h1`, `.about-lead`, `.about-colophon a`, `.custom-cursor__core`, and `.sr-only-focusable`).
- **Muted Ink (`#aaaaaa`, `--text-muted`, `--text-muted-rgb: 170, 170, 170`):** Navigation category labels, quote attributions, disabled `aria-current="page"` links, footer links, and social icons (`rgba(170, 170, 170, 0.25)` vertical rule in `#nav .portfolio-link`).
- **Primary Accent (`#ce2323`, `--accent-color`, `--accent-color-rgb: 206, 35, 35`):** Safelight crimson used for default article links, `:focus-visible` outlines (`rgba(206, 35, 35, 0.8)` with `2px` white halo), and search highlights. Avoid using `#ce2323` for small body prose on `#000000` (contrast is 3.89:1 — suitable for focus indicators, accents, and large display text, not small paragraphs).
- **Dark-Scheme Override (`@media (prefers-color-scheme: dark)` in `css/style.css` and `css/darkmode.css`):** Sets `--font-color: var(--text-color)`, `--link-color: #a7dfe4` (pale cyan, high contrast against `#000000`), `--line-color: #161d27`, and `#273435` inline `code` background.
- **Translucent Surfaces & Overlays:**
    - Navigation rail & top bar fades (`#cont::before`, `#top-bar-bg`, `#hover-carousel`): `linear-gradient` from `rgba(0, 0, 0, 0.9)` to `rgba(0, 0, 0, 0)`.
    - Mobile expanded nav sheet (`#cont.is-expanded`, `#safe-area-blur`): `rgba(0, 0, 0, 0.5)` with `backdrop-filter: blur(10px)` on `/` and `blur(25px)` on gallery/about pages.
    - Floating social dock (`.social-icons-container`): `rgba(50, 50, 50, 0.4)` (`#323232` base) with `backdrop-filter: blur(10px)` and `rgba(0, 0, 0, 0.5)` hover fill.
    - Photo credit badge (`.photo-credit`): `rgba(30, 30, 30, 0.75)` (`#1e1e1e` base) with `backdrop-filter: blur(10px)`, hover `rgba(45, 45, 45, 0.9)`.
    - Blockquote surface (`article blockquote`): `rgba(var(--text-color-rgb), 0.1)` (`#181818` composite over `#000000`).
    - Colophon hairlines (`.about-series-list li`, `.about-disambiguation`): `rgba(255, 255, 255, 0.08)`–`0.1`.

## Typography

- **Primary Stack (`Syne` + `Glow Sans SC Extended`):** Every page (including `/about/`) sets display and body text in `'Syne'` (self-hosted variable WOFF2 `assets/fonts/syne-latin.woff2` and `syne-latin-ext.woff2`, weights `400 800`, `font-display: swap`) paired with `'Glow Sans SC Extended'` (`assets/fonts/glowsans-sc-extended-bold.subset.woff2`, regenerated via `make fonts`), falling back to `'PingFang SC', 'Helvetica Neue', Helvetica, Arial, sans-serif`.
- **Hierarchy:**
    - Brand mark (`#main h1`, `#cont .brand-title`): `40px` bold (`line-height: 1`, `opacity: 0.5` resting, `1` on hover) on desktop; `clamp(22px, 6.5vw, 32px)` on `< 450px` mobile with `padding-right: 145px` to clear the fixed social dock.
    - Gallery titles (`.intro-header .post-heading h1`): `35px` bold uppercase (`0.08em` tracking) on desktop, `clamp(24px, 7vw, 32px)` on `< 768px`.
    - Navigation dock (`#nav`): `1.6em` (`~19px`) muted uppercase category labels (`0.1em` tracking) alongside `2em` (`24px` desktop, `1.95em` mobile) uppercase series links (`0.08em` tracking, `line-height: 1.25`).
    - Gallery prose & blockquotes (`article p`, `article blockquote`): bold `Syne` (`1.4em` prose, `1.25rem` desktop / `1.05em` mobile blockquotes, `0.05em` tracking, `text-wrap: pretty`), right-aligned `0.75em` muted attributions.
    - Colophon prose (`.about-colophon`): bold `700` weight `1rem` (`line-height: 1.75`, `0.05em` tracking), `1.1rem` `#ffffff` `.about-lead`, and `0.82rem` bold uppercase `0.18em`-tracked section headings.
- **Icons:** Embedded Font Awesome 4.7.0 subset (`SiteIcons` base64 WOFF in `css/header.css` and `css/main_style.css`) for Instagram, email (`@`), LinkedIn, and GitHub glyphs with zero external font requests.

## Layout

- **Gallery vertical spacing (`--gallery-block-gap: 10px`):** Centralized in `:root` in `css/style.css`. Keep vertical margins strictly on outer block containers (`.post-content > div[align='center']`, `.image-container`, `article blockquote`, `.post-content p`) and `0` margin on inner `<picture>` / `<img>` so margin collapsing stays uniform under `content-visibility: auto` (`contain-intrinsic-size: 900px 600px`).
- **Containers:** `.container-narrow` caps gallery pages at `750px` (`padding: 0 20px`); `.about-colophon` caps `/about/` at `720px`; `#cont .cont-inner` / `#main` fixes the desktop left navigation rail at `320px` (`padding: 20px 20px 30px 20px`), with `#hover-carousel` docked beside it at `left: 360px`, `width: 170px`.
- **Breakpoints:**
    - `450px` (`max-width: 449px` / `min-width: 450px`): Switches `#cont` from a full-width tap-to-expand mobile frosted sheet (`max-height: 100dvh`, internal scrollable `<nav>`) to a hover/focus-revealed desktop left rail, and hides `#hover-carousel` on mobile.
    - `768px` (`max-width: 768px` / `min-width: 769px`): Adjusts gallery typography, blockquotes, `.photo-credit` sizing, `.about-colophon` padding, and `.mobile-banner` positioning.
    - `1024px` (`max-width: 1023px`): Hides `canvas.ambient-canvas` (`css/ambient/ambient.css`) and legacy desktop search controls.
- **Safe areas & scroll hygiene:** Fixed top-right `.social-icons-desktop` uses `top: max(16px, env(safe-area-inset-top, 16px))` (`22px` on `/` desktop) and `right: max(20px, env(safe-area-inset-right, 20px))`; `#safe-area-blur` covers the iOS status-bar inset on mobile scroll; `.mobile-banner` adds `env(safe-area-inset-bottom)`; horizontal overflow is clipped (`overflow-x: hidden` / `clip`) and native scrollbars are hidden (`scrollbar-width: none`).

## Elevation, Motion & Atmosphere

- **Layering & translucency:** Chrome floats over photography via gradient scrims (`rgba(0, 0, 0, 0.9)` → transparent) and restrained `backdrop-filter: blur(10px|25px)` panels with soft dark elevation shadows (`0 2px 6px rgba(0, 0, 0, 0.3)` on docks/badges, `0 8px 32px rgba(0, 0, 0, 0.5)` on expanded mobile sheets).
- **Motion language (`--brand-ease: cubic-bezier(0.65, 0.05, 0, 1)`):** Shared easing curve across nav reveals (`0.3s`–`0.4s`), footer/banner fades, and carousel hover states (`scale(1.03)`). Cross-document View Transitions fade root snapshots in `140ms`; page-exit transitions blur/fade `#main` over `250ms`; `.scroll-reveal` translates `30px` upward over `0.6s ease-out`.
- **Film grain & custom cursor:** `css/grain.css` overlays base64 noise at `opacity: 0.06` stepped at `0.5s steps(6) infinite` (`z-index: 9999`, `pointer-events: none`). `css/cursor.css` renders a `20px` `#fff` `mix-blend-mode: difference` ring that scales to `3x` on interactive hover.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` disables View Transition animations, `.scroll-reveal` transforms, and the film-grain keyframe loop, and gates desktop ambient canvas loading.

## Shapes

- **Sharp photographic frames (`0px`):** Gallery images, `.photo-credit` badges (in `css/style.css`), modals, and buttons keep square corners to preserve darkroom/contact-sheet crispness.
- **Subtle chrome softening (`2px`–`6px`):** `2px` on `:focus-visible` outlines and carousel thumbnails; `3px` on `#nav` hover pills and `.hover-carousel-item` cards; `4px` on blockquotes, social icon buttons, and skip-links; `6px` on the outer `.social-icons-container` pill.
- **Circular cursor (`9999px` / `50%`):** `.custom-cursor__core` ring.

## Components

- **Universal Navigation Dock (`#cont`, `css/header.css` & `css/main_style.css`):** Single source of truth for the brand title (`Zhuang Liu`) and two-column `#nav` table (`.portfolio-category` + left-bordered `.portfolio-link`). Hover/focus-revealed on desktop (`>= 450px`); tap-expanded `100dvh` frosted sheet on mobile (`< 450px`) that fades to `opacity: 0.1` while scrolling down.
- **Floating Social Dock (`.social-icons-desktop`, `.social-icons-container`):** Fixed top-right `36px`-tall frosted capsule (`3px` padding, `30px × 30px` icon hit targets, `SiteIcons` glyphs) shared across desktop and mobile.
- **Hover Thumbnail Carousel (`#hover-carousel`, `css/main_style.css`):** Desktop-only (`>= 450px`) `170px`-wide frosted strip docked at `left: 360px` displaying `3:2` `object-fit: cover` preview frames (`opacity: 0.5` resting, `0.9` on hover) with ThumbHash placeholders.
- **Photo Credit Badge (`.photo-credit`):** Bottom-right frosted caption chip (`height: 28px` desktop, `24px` mobile, `backdrop-filter: blur(10px)`) anchored inside `.image-wrapper`.
- **Editorial Blockquote (`article blockquote`):** Full-width `rgba(var(--text-color-rgb), 0.1)` panel with `24px 28px` padding (`18px 20px` mobile), `4px` radius, bold `Syne` copy, and right-aligned em-dash attribution.
- **Mobile Banner & Scroll-Reveal Footer (`.mobile-banner`, `.project-footer`, `footer`):** `30px`-tall banner paired with `.scroll-reveal-instagram`, suppressed automatically whenever `#cont.is-expanded` covers the mobile viewport.

## Do's and Don'ts

- **Do** reuse `:root` tokens (`--bg-color`, `--text-color`, `--text-muted`, `--accent-color`, `--brand-ease`, `--gallery-block-gap`, `--mobile-banner-height`) and keep `css/style.css` and `css/main_style.css` synchronized when changing shared tokens.
- **Do** preserve user-set CSS values (font sizes, positions, spacing, safe-area insets) unless explicitly asked to change them.
- **Do** keep vertical gallery margins on outer containers (`.image-container`, `.post-content > div[align='center']`, `blockquote`, `p`) and `0` on inner `<picture>` / `<img>` elements.
- **Do** maintain `'Syne'` + `'Glow Sans SC Extended'` across all pages (including `/about/`) and rebuild the CJK subset via `make fonts` after adding new Chinese copy.
- **Do** honor `prefers-reduced-motion: reduce` and `env(safe-area-inset-*)` on every new animation or fixed viewport element.
- **Don't** introduce light-mode backgrounds, ornamental bento cards, external icon CDNs, extra font families, or CSS frameworks/bundlers.
- **Don't** use `#ce2323` for small body text over `#000000` (fails WCAG AA 4.5:1 normal-text contrast); use `#f2f2f2` / `#ffffff` for copy and `#a7dfe4` for dark-scheme links.
- **Don't** remove `:focus-visible` outlines or skip-links (`.sr-only-focusable`), or break mobile `#main h1` right-padding clearance against `.social-icons-desktop`.
- **Don't** edit generated gallery HTML (`p1/`–`p6/`) by hand for shared chrome changes — edit `scripts/templates/portfolio-shell.html` and run `make sync-pages`.
