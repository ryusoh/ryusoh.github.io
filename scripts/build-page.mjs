#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import sharp from 'sharp';
import { load as yamlLoad } from 'js-yaml';
import { rgbaToThumbHash, thumbHashToDataURL } from 'thumbhash';
import prettier from 'prettier';
import {
    getProjectPages,
    getProjectTitle,
    getNavLabel,
    buildNavRows,
    renderProjectPage,
    syncIndexNav,
    syncSitemap,
    syncAllPages,
    sortPagesForNav,
    formatHtml,
} from './sync-pages.mjs';
import {
    DEFAULT_OG_IMAGE,
    DEFAULT_OG_WIDTH,
    DEFAULT_OG_HEIGHT,
    escapeHtmlAttr,
    loadCommentaryMap,
    resolveImageAlt,
    containsCjk,
    toAbsoluteSiteUrl,
} from './seo.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const TEMPLATE_PATH = path.join(ROOT_DIR, 'scripts', 'templates', 'portfolio-shell.html');
const SIZES_ATTR = '(max-width: 480px) 100vw, (max-width: 768px) 90vw, 900px';
/* OSS image mirror for mainland-China fallback; see docs/china-image-mirror-plan.md */
const MIRROR_ORIGIN = 'https://lyeutsaon-mirror.oss-cn-hangzhou.aliyuncs.com';

/**
 * Sanitizes GPS coordinates and hardware serial numbers from a source JPEG image if present.
 * Uses exiftool if available; fails open silently if not installed.
 */
export function sanitizeImageMetadata(filePath) {
    if (!fs.existsSync(filePath)) return false;
    const ext = path.extname(filePath).toLowerCase();
    if (!['.jpg', '.jpeg'].includes(ext)) return false;
    try {
        execFileSync(
            'exiftool',
            [
                '-m',
                '-overwrite_original',
                '-gps:all=',
                '-serialnumber=',
                '-bodyserialnumber=',
                '-lensserialnumber=',
                filePath,
            ],
            { stdio: 'ignore' }
        );
        return true;
    } catch {
        return false;
    }
}

/**
 * Parses an index.md file with frontmatter and body.
 */
export function parseMarkdownSource(mdPath) {
    const rawContent = fs.readFileSync(mdPath, 'utf8');

    let frontmatter = {};
    let body = rawContent;

    const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (fmMatch) {
        try {
            frontmatter = yamlLoad(fmMatch[1]) || {};
        } catch {
            frontmatter = {};
        }
        body = fmMatch[2];
    }

    return { frontmatter, body };
}

/**
 * Ensures responsive image tiers (AVIF, WebP, 768w, 1200w) exist for an image.
 */
export async function ensureImageVariants(dir, filename) {
    const inputPath = path.join(dir, filename);
    if (!fs.existsSync(inputPath)) {
        throw new Error(`Image not found on disk: ${inputPath}`);
    }

    // Automatically strip GPS & hardware serial numbers from source JPEG if present
    sanitizeImageMetadata(inputPath);

    const ext = path.extname(filename);
    const baseName = path.basename(filename, ext);

    const avifPath = path.join(dir, `${baseName}.avif`);
    const webpPath = path.join(dir, `${baseName}.webp`);
    const avif1200Path = path.join(dir, `${baseName}-1200.avif`);
    const webp1200Path = path.join(dir, `${baseName}-1200.webp`);
    const avif768Path = path.join(dir, `${baseName}-768.avif`);
    const webp768Path = path.join(dir, `${baseName}-768.webp`);

    const image = sharp(inputPath);
    const meta = await image.metadata();
    const width = meta.width || 2048;
    const height = meta.height || 1365;

    // Generate tiers if missing
    if (!fs.existsSync(avifPath)) {
        await sharp(inputPath)
            .avif({ quality: 65, effort: 6, chromaSubsampling: '4:2:0' })
            .toFile(avifPath);
    }
    if (!fs.existsSync(webpPath)) {
        await sharp(inputPath).webp({ quality: 75, effort: 6 }).toFile(webpPath);
    }
    if (!fs.existsSync(avif1200Path)) {
        await sharp(inputPath)
            .resize({ width: 1200, withoutEnlargement: true })
            .avif({ quality: 65, effort: 6, chromaSubsampling: '4:2:0' })
            .toFile(avif1200Path);
    }
    if (!fs.existsSync(webp1200Path)) {
        await sharp(inputPath)
            .resize({ width: 1200, withoutEnlargement: true })
            .webp({ quality: 75, effort: 6 })
            .toFile(webp1200Path);
    }
    if (!fs.existsSync(avif768Path)) {
        await sharp(inputPath)
            .resize({ width: 768, withoutEnlargement: true })
            .avif({ quality: 65, effort: 6, chromaSubsampling: '4:2:0' })
            .toFile(avif768Path);
    }
    if (!fs.existsSync(webp768Path)) {
        await sharp(inputPath)
            .resize({ width: 768, withoutEnlargement: true })
            .webp({ quality: 75, effort: 6 })
            .toFile(webp768Path);
    }

    // Generate ThumbHash
    const { data: rawData, info: rawInfo } = await sharp(inputPath)
        .resize(100, 100, { fit: 'inside' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

    const hash = rgbaToThumbHash(rawInfo.width, rawInfo.height, rawData);
    const hashBase64 = Buffer.from(hash).toString('base64');
    const dataUrl = thumbHashToDataURL(hash);

    return {
        baseName,
        width,
        height,
        hashBase64,
        dataUrl,
    };
}

/**
 * Builds HTML picture element markup for a gallery photo.
 */
export function buildPictureElement(pageId, filename, altText, meta, isFirst, credit = null) {
    const loadingAttr = isFirst ? ' fetchpriority="high"' : ' loading="lazy"';
    const avifSrcset = `/assets/img/${pageId}/${meta.baseName}-768.avif 768w, /assets/img/${pageId}/${meta.baseName}-1200.avif 1200w, /assets/img/${pageId}/${meta.baseName}.avif 2048w`;
    const webpSrcset = `/assets/img/${pageId}/${meta.baseName}-768.webp 768w, /assets/img/${pageId}/${meta.baseName}-1200.webp 1200w, /assets/img/${pageId}/${meta.baseName}.webp 2048w`;
    /* Cross-origin retry target when the primary origin fails (see
     * docs/china-image-mirror-plan.md); handled by js/loader/imageFallback.js. */
    const mirrorFallback = ` data-fallbacks='["${MIRROR_ORIGIN}/assets/img/${pageId}/${meta.baseName}-1200.webp"]'`;

    let creditHtml = '';
    if (credit) {
        const handleMatch = credit.match(/@([a-zA-Z0-9_.]+)/);
        let formattedCredit = credit;
        if (handleMatch) {
            const handle = handleMatch[1];
            const handleLink = `<a href="https://www.instagram.com/${handle}/" target="_blank" rel="noopener noreferrer">@${handle}</a>`;
            const cleanCredit = credit.replace(/^[(\s]+/, '').replace(/[)\s]+$/, '');
            if (/^(by|photo by|photo:)\s+/i.test(cleanCredit)) {
                formattedCredit = `by ${handleLink}`;
            } else if (cleanCredit.startsWith('@')) {
                formattedCredit = `by ${handleLink}`;
            } else {
                formattedCredit = cleanCredit.replace(`@${handle}`, handleLink);
            }
        }
        creditHtml = `\n        <span class="photo-credit">${formattedCredit}</span>`;
    }

    if (creditHtml) {
        return `<div align="center" class="image-container">
    <div class="image-wrapper">
        <picture>
            <source
                type="image/avif"
                srcset="${avifSrcset}"
                sizes="${SIZES_ATTR}"
            />
            <source
                type="image/webp"
                srcset="${webpSrcset}"
                sizes="${SIZES_ATTR}"
            />
            <img
                data-thumbhash="${meta.hashBase64}"${mirrorFallback}
                style="background-image: url('${meta.dataUrl}'); background-size: cover; background-position: center;"
                src="/assets/img/${pageId}/${filename}"
                alt="${altText}"${loadingAttr}
                width="${meta.width}"
                height="${meta.height}"
                decoding="async"
            />
        </picture>${creditHtml}
    </div>
</div>`;
    }

    return `<div align="center">
    <picture>
        <source
            type="image/avif"
            srcset="${avifSrcset}"
            sizes="${SIZES_ATTR}"
        />
        <source
            type="image/webp"
            srcset="${webpSrcset}"
            sizes="${SIZES_ATTR}"
        />
        <img
            data-thumbhash="${meta.hashBase64}"${mirrorFallback}
            style="background-image: url('${meta.dataUrl}'); background-size: cover; background-position: center;"
            src="/assets/img/${pageId}/${filename}"
            alt="${altText}"${loadingAttr}
            width="${meta.width}"
            height="${meta.height}"
            decoding="async"
        />
    </picture>
</div>`;
}

/**
 * Resolves a Python executable that has fontTools installed (checking python3 first,
 * then falling back to the interpreter in pyftsubset's shebang on Homebrew setups).
 */
export function resolveFontToolsPython() {
    try {
        execFileSync('python3', ['-c', 'import fontTools'], { stdio: 'ignore' });
        return 'python3';
    } catch {
        for (const candidate of ['/opt/homebrew/bin/pyftsubset', '/usr/local/bin/pyftsubset']) {
            if (fs.existsSync(candidate)) {
                const firstLine = fs.readFileSync(candidate, 'utf8').split('\n')[0] || '';
                if (firstLine.startsWith('#!')) {
                    return firstLine.slice(2).trim();
                }
            }
        }
        return 'python3';
    }
}

/**
 * Automatically extracts CJK characters and updates the WOFF2 font subset.
 */
export function updateFontSubsets() {
    const scriptPath = path.join(ROOT_DIR, 'tools', 'subset_fonts.py');
    if (!fs.existsSync(scriptPath)) return false;
    try {
        execFileSync(resolveFontToolsPython(), [scriptPath], { stdio: 'inherit' });
        return true;
    } catch {
        return false;
    }
}

/**
 * Updates js/preloader.js to include the given project page's images.
 */
export async function updatePreloader(pageId, imageFilenames) {
    const preloaderPath = path.join(ROOT_DIR, 'js', 'preloader.js');
    if (!fs.existsSync(preloaderPath)) return;

    let content = fs.readFileSync(preloaderPath, 'utf8');

    // 1. Update imageDirectories
    const dirRegex = /(this\.imageDirectories\s*=\s*\{)([\s\S]*?)(\};)/;
    if (dirRegex.test(content) && !content.includes(`${pageId}: '/assets/img/${pageId}/'`)) {
        content = content.replace(
            dirRegex,
            `$1$2    ${pageId}: '/assets/img/${pageId}/',\n            $3`
        );
    }

    // 2. Update assetSets
    const assetListStr = imageFilenames
        .map((f) => `                    '/assets/img/${pageId}/${f}',`)
        .join('\n');
    const assetBlockStr = `                ${pageId}: [\n${assetListStr}\n                ],`;

    const setRegex = new RegExp(`(${pageId}\\s*:\\s*\\[[\\s\\S]*?\\],?)`, 'm');
    if (setRegex.test(content)) {
        content = content.replace(setRegex, assetBlockStr);
    } else {
        const setsBlockRegex = /(this\.assetSets\s*=\s*\{)([\s\S]*?)(\n\s*\}\s*;)/;
        if (setsBlockRegex.test(content)) {
            content = content.replace(setsBlockRegex, `$1$2\n${assetBlockStr}$3`);
        }
    }

    try {
        const options = await prettier.resolveConfig(preloaderPath);
        content = await prettier.format(content, { ...options, filepath: preloaderPath });
    } catch {
        // keep content as-is
    }

    fs.writeFileSync(preloaderPath, content, 'utf8');
}

/**
 * Builds a single portfolio page from markdown.
 * @param {string} pageId e.g. 'p5'
 */
export async function buildPage(pageId, options = {}) {
    const { syncGlobal = true } = options;
    const cleanId = String(pageId).toLowerCase().trim();
    console.log(`Building portfolio page ${cleanId}...`);

    // 1. Locate markdown
    const mdPaths = [
        path.join(ROOT_DIR, 'assets', 'img', cleanId, 'index.md'),
        path.join(ROOT_DIR, cleanId, 'index.md'),
    ];
    let mdPath = mdPaths.find((p) => fs.existsSync(p));

    if (!mdPath) {
        throw new Error(
            `Source markdown file not found for ${cleanId}. Create ${mdPaths[0]} or ${mdPaths[1]}.`
        );
    }

    const { frontmatter, body } = parseMarkdownSource(mdPath);
    const commentaryMap = loadCommentaryMap(ROOT_DIR, cleanId);
    const imgDir = path.join(ROOT_DIR, 'assets', 'img', cleanId);
    if (!fs.existsSync(imgDir)) {
        fs.mkdirSync(imgDir, { recursive: true });
    }

    const lines = body.split('\n');
    const contentBlocks = [];
    const imageFilenames = [];
    let currentQuoteLines = [];
    let isFirstImage = true;
    let heroMeta = null;
    let heroFilename = null;
    let heroAlt = null;

    async function flushQuote() {
        if (currentQuoteLines.length === 0) return;
        const rawQuote = currentQuoteLines.join('\n').trim();
        currentQuoteLines = [];

        // Separate footer / attribution HTML if present
        let footerHtml = '';
        let quoteBody = rawQuote;

        const footerMatch = quoteBody.match(/(<!--[\s\S]*?-->\s*)?(<footer[\s\S]*?<\/footer>)/i);
        if (footerMatch) {
            footerHtml = footerMatch[2].trim();
            quoteBody = quoteBody.replace(footerMatch[0], '').trim();
        }

        // Parse paragraphs
        const paragraphs = quoteBody
            .split(/\n\s*\n/)
            .filter((p) => p.trim())
            .map((p) => {
                const text = p.trim();
                if (text.startsWith('<p>') && text.endsWith('</p>')) {
                    return text;
                }
                return `<p>${text}</p>`;
            })
            .join('\n');

        const parts = [paragraphs, footerHtml].filter(Boolean);
        const langAttr = containsCjk(rawQuote) ? ' lang="zh-Hant"' : '';
        contentBlocks.push(`<blockquote${langAttr}>\n    ${parts.join('\n    ')}\n</blockquote>`);
    }

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();

        if (!line) {
            await flushQuote();
            continue;
        }

        // Horizontal rule
        if (line === '---' || line === '***') {
            await flushQuote();
            contentBlocks.push('<hr />');
            continue;
        }

        // Image line: filename.ext [| custom alt/credit] or filename.ext (by @handle)
        const imgMatch = line.match(
            /^([^\s|()]+\.(?:jpe?g|JPG|png|webp|avif))(?:\s*\|\s*(.*)|\s*\((.*?)\))?$/i
        );
        if (imgMatch) {
            await flushQuote();
            const filename = imgMatch[1].trim();
            const rawExtra = (imgMatch[2] || imgMatch[3] || '').trim();
            let customAlt = null;
            let credit = null;

            if (rawExtra) {
                if (
                    rawExtra.startsWith('@') ||
                    rawExtra.toLowerCase().startsWith('by ') ||
                    rawExtra.toLowerCase().startsWith('photo by') ||
                    rawExtra.toLowerCase().startsWith('photo:')
                ) {
                    credit = rawExtra;
                    customAlt = `Self portrait by ${rawExtra
                        .replace(/^by\s+/i, '')
                        .replace(/^photo by:?\s+/i, '')
                        .replace(/^photo:\s+/i, '')}`;
                } else {
                    customAlt = rawExtra;
                }
            }

            imageFilenames.push(filename);

            const meta = await ensureImageVariants(imgDir, filename);
            const resolvedAlt = resolveImageAlt(customAlt, commentaryMap, filename);
            if (isFirstImage) {
                heroMeta = meta;
                heroFilename = filename;
                heroAlt = resolvedAlt;
            }
            const pictureHtml = buildPictureElement(
                cleanId,
                filename,
                resolvedAlt,
                meta,
                isFirstImage,
                credit
            );
            contentBlocks.push(pictureHtml);
            isFirstImage = false;
            continue;
        }

        // Blockquote
        if (line.startsWith('>')) {
            currentQuoteLines.push(line.replace(/^>\s?/, ''));
            continue;
        }

        // Continuation line inside blockquote
        if (currentQuoteLines.length > 0) {
            currentQuoteLines.push(line);
            continue;
        }

        // Raw HTML or paragraph
        await flushQuote();
        contentBlocks.push(line);
    }

    await flushQuote();

    const postContent = contentBlocks.join('\n\n');

    // 2. Prepare metadata
    const title = frontmatter.title || getProjectTitle(cleanId);
    const heading = title.toUpperCase();
    const pageTitle = heading;
    const description =
        frontmatter.description ||
        `${title} - A street photography series by Zhuang Liu capturing West Coast street culture.`;
    const BASE_KEYWORDS = [
        'Zhuang Liu',
        'Zhuang Liu photographer',
        'Zhuang Liu photography',
        'street photography',
    ];
    const extraKeywords = Array.isArray(frontmatter.keywords) ? frontmatter.keywords : [];
    const keywordsList = Array.from(new Set([...BASE_KEYWORDS, ...extraKeywords]));
    const keywords = keywordsList.join(', ');
    const canonical = `https://www.lyeutsaon.com/${cleanId}/`;
    const navLabel = getNavLabel(cleanId, title);
    const metaTitle = `${title} | Zhuang Liu Photography`;
    const metaDesc = description;
    let ogImage = DEFAULT_OG_IMAGE;
    let ogImageWidth = DEFAULT_OG_WIDTH;
    let ogImageHeight = DEFAULT_OG_HEIGHT;
    let ogImageAlt = escapeHtmlAttr(metaTitle);

    if (frontmatter.ogImage) {
        ogImage = toAbsoluteSiteUrl(frontmatter.ogImage, cleanId);
        const relOgPath = ogImage.replace(/^https?:\/\/[^/]+\//, '');
        const diskOgPath = path.join(ROOT_DIR, relOgPath);
        if (fs.existsSync(diskOgPath)) {
            const ogMeta = await sharp(diskOgPath).metadata();
            ogImageWidth = ogMeta.width || DEFAULT_OG_WIDTH;
            ogImageHeight = ogMeta.height || DEFAULT_OG_HEIGHT;
        }
        if (heroAlt) {
            ogImageAlt = heroAlt;
        }
    } else if (heroMeta && heroFilename) {
        ogImage = toAbsoluteSiteUrl(heroFilename, cleanId);
        ogImageWidth = heroMeta.width;
        ogImageHeight = heroMeta.height;
        ogImageAlt = heroAlt || escapeHtmlAttr(metaTitle);
    }

    const heroPreload = heroMeta
        ? `<link
            rel="preload"
            as="image"
            type="image/avif"
            href="/assets/img/${cleanId}/${heroMeta.baseName}-768.avif"
            imagesrcset="/assets/img/${cleanId}/${heroMeta.baseName}-768.avif 768w, /assets/img/${cleanId}/${heroMeta.baseName}-1200.avif 1200w, /assets/img/${cleanId}/${heroMeta.baseName}.avif 2048w"
            imagesizes="${SIZES_ATTR}"
            fetchpriority="high"
        />`
        : '';

    const pageData = {
        navLabel,
        pageTitle,
        description,
        keywords,
        canonical,
        metaTitle,
        metaDesc,
        ogImage,
        ogImageWidth,
        ogImageHeight,
        ogImageAlt,
        heading,
        heroPreload,
        postContent,
    };

    // 3. Ensure target directory
    const pageDir = path.join(ROOT_DIR, cleanId);
    if (!fs.existsSync(pageDir)) {
        fs.mkdirSync(pageDir, { recursive: true });
    }

    // 4. Render HTML from canonical shell template
    const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
    let allPages = getProjectPages();
    if (!allPages.includes(cleanId)) {
        allPages.push(cleanId);
        allPages = sortPagesForNav(allPages);
    }

    const rawHtml = renderProjectPage(cleanId, pageData, allPages, template);
    const htmlPath = path.join(pageDir, 'index.html');
    const formattedHtml = await formatHtml(rawHtml, htmlPath);

    fs.writeFileSync(htmlPath, formattedHtml, 'utf8');
    console.log(`Generated ${htmlPath}`);

    // 5. Update index.html, all project page navigation docks, sitemap.xml, and font subsets
    if (syncGlobal) {
        await syncAllPages();
        await updatePreloader(cleanId, imageFilenames);
        updateFontSubsets();
    }

    return {
        htmlPath,
        imageCount: imageFilenames.length,
    };
}

// Direct CLI invocation
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const noSync = args.includes('--no-sync');
    const pageId = args.find((a) => !a.startsWith('--'));

    if (!pageId) {
        console.error('Usage: node scripts/build-page.mjs <pageId> [--no-sync] (e.g. p5)');
        process.exit(1);
    }

    buildPage(pageId, { syncGlobal: !noSync })
        .then(() => {
            console.log('Build completed successfully.');
            process.exit(0);
        })
        .catch((err) => {
            console.error('Build failed:', err);
            process.exit(1);
        });
}
