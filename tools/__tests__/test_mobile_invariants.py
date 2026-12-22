"""Deterministic checks for mobile viewport and font-preload HTML invariants."""

from __future__ import annotations

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
STATIC_ENTRYPOINTS = (
    "index.html",
    "about/index.html",
    "scripts/templates/portfolio-shell.html",
)
PROJECT_DIR_RE = re.compile(r"^p\d+$", re.IGNORECASE)
EXCLUDED_PROJECT_DIRS = frozenset({"p98", "p99"})
VIEWPORT_RE = re.compile(
    r'<meta\s+[^>]*name="viewport"[^>]*content="([^"]+)"',
    re.IGNORECASE | re.DOTALL,
)
FONT_PRELOAD_RE = re.compile(
    r'<link\s+[^>]*rel="preload"[^>]*href="/assets/fonts/syne-latin\.woff2"[^>]*>',
    re.IGNORECASE | re.DOTALL,
)


def _html_entrypoints() -> tuple[str, ...]:
    project_pages = sorted(
        f"{entry.name}/index.html"
        for entry in REPO_ROOT.iterdir()
        if entry.is_dir()
        and PROJECT_DIR_RE.match(entry.name)
        and entry.name.lower() not in EXCLUDED_PROJECT_DIRS
        and (entry / "index.html").is_file()
    )
    return (*STATIC_ENTRYPOINTS, *project_pages)


def test_html_entrypoints_use_viewport_fit_cover() -> None:
    """All page entrypoints and the shell template must set viewport-fit=cover."""
    entrypoints = _html_entrypoints()
    assert entrypoints, "No HTML entrypoints discovered"
    for rel in entrypoints:
        html = (REPO_ROOT / rel).read_text(encoding="utf-8")
        match = VIEWPORT_RE.search(html)
        assert match is not None, f"{rel}: missing <meta name='viewport'>"
        tokens = {part.strip().lower() for part in match.group(1).split(",")}
        assert "viewport-fit=cover" in tokens, (
            f"{rel}: viewport meta must contain viewport-fit=cover (got {match.group(1)!r})"
        )


def test_html_entrypoints_preload_syne_latin() -> None:
    """All page entrypoints and the shell template must preload syne-latin.woff2."""
    entrypoints = _html_entrypoints()
    assert entrypoints, "No HTML entrypoints discovered"
    for rel in entrypoints:
        html = (REPO_ROOT / rel).read_text(encoding="utf-8")
        match = FONT_PRELOAD_RE.search(html)
        assert match is not None, (
            f"{rel}: missing /assets/fonts/syne-latin.woff2 preload link"
        )
        tag = match.group(0)
        assert 'as="font"' in tag, f"{rel}: font preload missing as='font'"
        assert "crossorigin" in tag, f"{rel}: font preload missing crossorigin"
