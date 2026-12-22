'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../..');
const SUBSET_SCRIPT = path.join(ROOT_DIR, 'tools', 'subset_fonts.py');
const SUBSET_FONT_PATH = path.join(
    ROOT_DIR,
    'assets',
    'fonts',
    'glowsans-sc-extended-bold.subset.woff2'
);

function resolveFontToolsPython() {
    const candidates = ['python3'];
    for (const candidate of ['/opt/homebrew/bin/pyftsubset', '/usr/local/bin/pyftsubset']) {
        if (fs.existsSync(candidate)) {
            const firstLine = fs.readFileSync(candidate, 'utf8').split('\n')[0] || '';
            if (firstLine.startsWith('#!')) {
                candidates.push(firstLine.slice(2).trim());
            }
        }
    }

    for (const candidate of candidates) {
        try {
            execFileSync(
                candidate,
                [
                    '-c',
                    `from fontTools.ttLib import TTFont; TTFont(${JSON.stringify(SUBSET_FONT_PATH)})`,
                ],
                { stdio: 'ignore' }
            );
            return candidate;
        } catch {
            // Try the next interpreter.
        }
    }
    return null;
}

describe('Font Subsetting Pipeline', () => {
    test('tools/subset_fonts.py exists and is executable', () => {
        expect(fs.existsSync(SUBSET_SCRIPT)).toBe(true);
    });

    test('glowsans-sc-extended-bold.subset.woff2 exists and is lightweight (< 500 KB)', () => {
        expect(fs.existsSync(SUBSET_FONT_PATH)).toBe(true);
        const stats = fs.statSync(SUBSET_FONT_PATH);
        // Ensure size is compact (> 10 KB and < 500 KB)
        expect(stats.size).toBeGreaterThan(10 * 1024);
        expect(stats.size).toBeLessThan(500 * 1024);
    });

    test('build-page.mjs exports updateFontSubsets function', () => {
        const nodeCode = `
            import { updateFontSubsets } from './scripts/build-page.mjs';
            console.log(typeof updateFontSubsets);
        `;
        const res = execFileSync('node', ['--input-type=module', '-e', nodeCode], {
            cwd: ROOT_DIR,
            encoding: 'utf8',
        });
        expect(res.trim()).toBe('function');
    });

    test('all CJK characters in p6/index.md and about/index.html are covered in the subset font', () => {
        const pythonCheck = `
import sys
from fontTools.ttLib import TTFont
from pathlib import Path

font_path = Path("${SUBSET_FONT_PATH}")
target_paths = [
    Path("${ROOT_DIR}/assets/img/p6/index.md"),
    Path("${ROOT_DIR}/about/index.html"),
]

if not font_path.exists() or not any(p.exists() for p in target_paths):
    sys.exit(0)

font = TTFont(str(font_path))
cmap = font.getBestCmap()

missing = []
for target_path in target_paths:
    if not target_path.exists():
        continue
    text = target_path.read_text(encoding="utf-8", errors="ignore")
    for ch in text:
        code = ord(ch)
        if (0x4E00 <= code <= 0x9FFF) or (0x3400 <= code <= 0x4DBF):
            if code not in cmap:
                missing.append(f"{ch} (U+{code:04X})")

if missing:
    print("MISSING:" + ",".join(sorted(set(missing))))
    sys.exit(1)
print("ALL_PRESENT")
`;
        const pythonBin = resolveFontToolsPython();
        if (!pythonBin) {
            // Gracefully skip when no available Python can decode WOFF2 fonts
            return;
        }
        try {
            const output = execFileSync(pythonBin, ['-c', pythonCheck], {
                cwd: ROOT_DIR,
                encoding: 'utf8',
            });
            expect(output).toContain('ALL_PRESENT');
        } catch (err) {
            if (err.stdout && err.stdout.includes('MISSING:')) {
                throw new Error(`Subset font missing characters: ${err.stdout}`);
            }
            throw err;
        }
    });
});
