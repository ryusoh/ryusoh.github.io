/**
 * @jest-environment jsdom
 *
 * Tests for SEO and GEO (Generative Engine Optimization) infrastructure:
 * Schema.org @graph entity disambiguation, commentary alt-text hydration,
 * CJK blockquote locale tagging, Google Image Sitemap, robots.txt scoping,
 * and deterministic llms.txt / llms-full.txt manifests.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../../');
const SITE_ORIGIN = 'https://www.lyeutsaon.com';
const PERSON_ID = `${SITE_ORIGIN}/#person`;

function parseJsonLd(html) {
    const match = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    expect(match).not.toBeNull();
    return JSON.parse(match[1]);
}

function getActiveProjectIds() {
    return fs
        .readdirSync(ROOT_DIR, { withFileTypes: true })
        .filter(
            (d) =>
                d.isDirectory() &&
                /^p\d+$/i.test(d.name) &&
                !['p98', 'p99'].includes(d.name.toLowerCase()) &&
                fs.existsSync(path.join(ROOT_DIR, d.name, 'index.html'))
        )
        .map((d) => d.name);
}

describe('SEO & GEO Site Infrastructure', () => {
    test('index.html defines a valid @graph with disambiguated Person, WebSite, CollectionPage, and existing portrait asset', () => {
        const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
        const ld = parseJsonLd(indexHtml);
        expect(Array.isArray(ld['@graph'])).toBe(true);

        const person = ld['@graph'].find((n) => n['@type'] === 'Person');
        const website = ld['@graph'].find((n) => n['@type'] === 'WebSite');
        const collection = ld['@graph'].find((n) => n['@type'] === 'CollectionPage');
        const monograph = ld['@graph'].find((n) => n['@type'] === 'Book');

        expect(person).toBeDefined();
        expect(person['@id']).toBe(PERSON_ID);
        expect(person.mainEntityOfPage).toBe(`${SITE_ORIGIN}/`);
        expect(person.identifier).toBe('lyeutsaon');
        expect(person.alternateName).toContain('lyeutsaon');
        expect(person.alternateName).toContain('刘壮');
        expect(person.alternateName).toContain('劉壯');
        expect(person.disambiguatingDescription).toMatch(/San Francisco Bay Area/);
        expect(person.disambiguatingDescription).toMatch(/lyeutsaon\.com/);
        expect(person.disambiguatingDescription).toMatch(/Google/);
        expect(person.disambiguatingDescription).toMatch(/Arista Networks/);
        expect(person.jobTitle).toBe('Street Photographer');
        expect(person.knowsAbout).not.toContain('Urban Documentary Photography');
        expect(indexHtml).not.toMatch(/documentary/i);
        expect(person.alumniOf).toHaveLength(2);
        expect(person.alumniOf.map((a) => a.name)).toEqual([
            'University of California, Irvine',
            'Zhejiang University',
        ]);
        expect(person.knowsAbout).toContain('High-Contrast Monochrome Photography');
        expect(person.knowsAbout).toContain('Slow-Shutter Kinetic Blur');
        expect(person.knowsAbout).toContain('Direct Flash Photography');
        expect(person.knowsAbout).toContain('Infinite Systems');
        expect(person.knowsAbout).toContain('Computer Networking');
        expect(person.knowsAbout).toContain('Distributed Systems');

        // Regression guard: Person image URL must resolve to an actual file on disk (no 404 avatar)
        const portraitRel = person.image.contentUrl.replace(`${SITE_ORIGIN}/`, '');
        expect(fs.existsSync(path.join(ROOT_DIR, portraitRel))).toBe(true);

        expect(website).toBeDefined();
        expect(website.creator).toEqual({ '@id': PERSON_ID });
        expect(monograph).toBeDefined();
        expect(monograph.name).toBe('Infinite Systems');
        expect(monograph.author).toEqual({ '@id': PERSON_ID });
        expect(collection).toBeDefined();
        expect(collection.hasPart.length).toBeGreaterThanOrEqual(1);
    });

    test('only index.html brand title links to /about/; project pages do not link to /about/', () => {
        const excludedDirs = new Set([
            'node_modules',
            'reports',
            'coverage',
            'contact-sheets',
            'contact-sheet-ledger',
            'docs',
            'about',
            'dist',
            'p98',
            'p99',
        ]);
        const publicHtmlFiles = [];
        const walk = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                if (entry.name.startsWith('.') || excludedDirs.has(entry.name)) {
                    continue;
                }
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walk(full);
                } else if (entry.isFile() && entry.name.endsWith('.html')) {
                    publicHtmlFiles.push(path.relative(ROOT_DIR, full));
                }
            }
        };
        walk(ROOT_DIR);

        expect(publicHtmlFiles).toContain('index.html');
        expect(publicHtmlFiles).toContain(
            path.join('scripts', 'templates', 'portfolio-shell.html')
        );

        for (const relPath of publicHtmlFiles) {
            const html = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
            document.documentElement.innerHTML = html;

            const navElements = [...document.querySelectorAll('a[href], area[href]')];
            const aboutTargets = navElements
                .map((el) => el.getAttribute('href'))
                .filter((href) => /(?:^|\/|\.)about(?:\/|\.html|$|[?#])/i.test(href || ''));

            if (relPath === 'index.html') {
                expect(aboutTargets).toEqual(['/about/']);
                const brandLink = document.querySelector('#main h1 a');
                expect(brandLink?.getAttribute('href')).toBe('/about/');
            } else {
                expect({ file: relPath, aboutTargets }).toEqual({
                    file: relPath,
                    aboutTargets: [],
                });
            }
        }

        const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
        document.documentElement.innerHTML = indexHtml;
        expect(document.querySelector('footer a[href*="about"]')).toBeNull();
        expect(document.querySelector('.footer-about-link')).toBeNull();
    });

    test('about/index.html provides a single-h1 ProfilePage aligned with visible disambiguation prose', () => {
        const aboutPath = path.join(ROOT_DIR, 'about', 'index.html');
        expect(fs.existsSync(aboutPath)).toBe(true);

        const aboutHtml = fs.readFileSync(aboutPath, 'utf8');
        document.documentElement.innerHTML = aboutHtml;

        expect(document.querySelectorAll('h1')).toHaveLength(1);
        expect(document.querySelectorAll('h2').length).toBeGreaterThanOrEqual(3);

        const bodyText = document.body.textContent;
        expect(bodyText).toContain('lyeutsaon');
        expect(bodyText).toContain('刘壮');
        expect(bodyText).toContain('劉壯');
        expect(bodyText).toContain('San Francisco Bay Area');
        expect(bodyText).toContain('Los Angeles');
        expect(bodyText).toContain('Shanghai');
        expect(bodyText).toContain('Google');
        expect(bodyText).toContain('Arista Networks');
        expect(bodyText).toContain('University of California, Irvine');
        expect(bodyText).toContain('Zhejiang University');
        expect(bodyText).toContain('linkedin.com/in/zhuangliudev');
        expect(
            document.querySelector('.about-disambiguation a[href="mailto:info@lyeutsaon.com"]')
        ).not.toBeNull();
        expect(document.querySelector('.about-colophon a[href*="github.com"]')).toBeNull();
        expect(bodyText).toContain('Our San Jose');
        expect(bodyText).toContain('Works/San José');
        expect(bodyText).toContain('Onward: A Decade of Photography');
        expect(bodyText).toContain('Leica Store SF');
        expect(bodyText).toContain('What We Love: Street Photography');
        expect(bodyText).toContain('Galeria 81 Stopni');
        expect(bodyText).toContain('1086 Howard St');
        expect(bodyText).not.toContain('hotsauceliuliu');

        const aboutCss = fs.readFileSync(path.join(ROOT_DIR, 'css', 'about.css'), 'utf8');
        expect(aboutCss).toContain("'Syne'");
        expect(aboutCss).not.toMatch(/font-family:\s*'Helvetica Neue'/);
        expect(aboutCss).toContain('font-weight: 700');
        expect(aboutCss).not.toMatch(/font-weight:\s*(?:400|500)\b/);
        expect(aboutCss).toMatch(/\.about-colophon em\s*\{[^}]*font-style:\s*normal/);
        expect(aboutCss).toMatch(/\.about-colophon\s+\.about-series-list/);
        expect(aboutCss).toMatch(/\.about-colophon\s+\.about-disambiguation/);

        const googlebotMeta = document.querySelector('meta[name="googlebot"]');
        expect(googlebotMeta).toBeNull();
        const robotsMeta = document.querySelector('meta[name="robots"]');
        if (robotsMeta) {
            expect(robotsMeta.getAttribute('content')).not.toMatch(/\bnoindex\b/i);
        }

        expect(document.querySelector('script[src="../js/block-navigation.js"]')).not.toBeNull();
        const introHeader = document.querySelector('.intro-header');
        expect(introHeader.getAttribute('data-block-nav')).toBe('ignore');
        const sections = Array.from(document.querySelectorAll('.about-colophon > section'));
        expect(sections).toHaveLength(4);
        expect(sections.every((s) => s.getAttribute('data-block-nav') === 'block')).toBe(true);

        expect(aboutHtml).not.toMatch(/documentary/i);

        const portrait = document.querySelector('.about-portrait img');
        expect(portrait).not.toBeNull();
        expect(portrait.getAttribute('src')).toBe('/assets/img/about/about.jpg');
        expect(portrait.getAttribute('width')).toBe('2048');
        expect(portrait.getAttribute('height')).toBe('1365');
        expect((portrait.getAttribute('alt') || '').trim().length).toBeGreaterThan(0);
        expect(portrait.getAttribute('data-thumbhash')).toBeTruthy();
        const portraitSources = document.querySelectorAll('.about-portrait source');
        expect(portraitSources).toHaveLength(2);
        for (const source of portraitSources) {
            expect(source.sizes).toBe(
                '(max-width: 720px) calc(100vw - 36px), (max-width: 768px) 684px, 720px'
            );
        }

        const bioSection = document.querySelector('[aria-labelledby="bio-heading"]');
        const portraitFigure = bioSection.querySelector('.about-portrait');
        expect(portraitFigure).not.toBeNull();
        expect(portraitFigure.previousElementSibling.classList.contains('about-lead')).toBe(true);
        expect(portraitFigure.nextElementSibling.tagName).toBe('P');

        for (const variant of [
            'about.jpg',
            'about.avif',
            'about.webp',
            'about-1200.avif',
            'about-1200.webp',
            'about-768.avif',
            'about-768.webp',
        ]) {
            expect(fs.existsSync(path.join(ROOT_DIR, 'assets', 'img', 'about', variant))).toBe(
                true
            );
        }

        const ld = parseJsonLd(aboutHtml);
        const profilePage = ld['@graph'].find((n) => n['@type'] === 'ProfilePage');
        expect(profilePage).toBeDefined();
        expect(profilePage.mainEntity).toEqual({ '@id': PERSON_ID });
        const exhibitions = ld['@graph'].filter((n) => n['@type'] === 'ExhibitionEvent');
        expect(exhibitions).toHaveLength(4);
        for (const exhibition of exhibitions) {
            expect(exhibition.contributor).toEqual({ '@id': PERSON_ID });
        }

        const exhibitionItems = Array.from(document.querySelectorAll('.about-exhibition-list li'));
        expect(exhibitionItems).toHaveLength(4);
        for (const [index, item] of exhibitionItems.entries()) {
            const header = item.querySelector('.about-exhibition-header');
            expect(header).not.toBeNull();
            expect(header.querySelector('.about-series-title')).not.toBeNull();
            expect(header.querySelector('.about-exhibition-date')).not.toBeNull();
            const venue = item.querySelector('.about-exhibition-venue');
            expect(venue).not.toBeNull();
            expect(venue.textContent).toContain(
                exhibitions[index].location.address.addressLocality
            );
        }
    });

    test('all active gallery pages emit absolute OG images, ImageGallery JSON-LD, and hydrated commentary alt text', () => {
        const pages = getActiveProjectIds();
        expect(pages.length).toBeGreaterThan(0);

        for (const page of pages) {
            const html = fs.readFileSync(path.join(ROOT_DIR, page, 'index.html'), 'utf8');
            const ogImg = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
            const twImg = html.match(/<meta\s+name="twitter:image"\s+content="([^"]+)"/i);

            expect(ogImg).not.toBeNull();
            expect(ogImg[1].startsWith(`${SITE_ORIGIN}/assets/img/`)).toBe(true);
            expect(twImg).not.toBeNull();
            expect(twImg[1]).toBe(ogImg[1]);

            const ld = parseJsonLd(html);
            const gallery = ld['@graph'].find((n) => n['@type'] === 'ImageGallery');
            const breadcrumb = ld['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
            expect(gallery).toBeDefined();
            expect(breadcrumb).toBeDefined();
            expect(gallery.author).toEqual({ '@id': PERSON_ID });
            expect(gallery.associatedMedia.length).toBeGreaterThan(0);

            const commPath = path.join(ROOT_DIR, 'assets', 'img', page, 'commentary.json');
            if (fs.existsSync(commPath)) {
                expect(html).not.toContain('alt="Street photography by Zhuang Liu"');
            }
        }
    });

    test('sitemap.xml includes Google Image Sitemap namespace, includes indexable /about/, and escapes image captions', () => {
        const sitemap = fs.readFileSync(path.join(ROOT_DIR, 'sitemap.xml'), 'utf8');
        expect(sitemap).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
        expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/</loc>`);
        expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/about/</loc>`);
        expect(sitemap).toContain('<image:image>');
        expect(sitemap).toContain('<image:loc>');
        expect(sitemap).toContain('<image:caption>');
        expect(sitemap).not.toContain('&amp;quot;');
    });

    test('llms.txt, llms-full.txt, and robots.txt scope crawlers to public portfolio content', () => {
        const llms = fs.readFileSync(path.join(ROOT_DIR, 'llms.txt'), 'utf8');
        const llmsFull = fs.readFileSync(path.join(ROOT_DIR, 'llms-full.txt'), 'utf8');
        const robots = fs.readFileSync(path.join(ROOT_DIR, 'robots.txt'), 'utf8');

        expect(llms).toContain('# Zhuang Liu (lyeutsaon)');
        expect(llms).toContain('刘壮');
        expect(llms).toContain('劉壯');
        expect(llms).toContain('San Francisco Bay Area');
        expect(llms).toContain('Shanghai');
        expect(llms).toContain('Google');
        expect(llms).toContain('Arista Networks');
        expect(llms).toContain('University of California, Irvine');
        expect(llms).toContain('Zhejiang University');
        expect(llms).toContain('## Selected Exhibitions');
        expect(llms).toContain('Leica Store SF');
        expect(llms).toContain('Works/San José');
        expect(llms).toContain('Galeria 81 Stopni');
        expect(llms).not.toContain('hotsauceliuliu');
        expect(llms).not.toMatch(/documentary/i);
        expect(llmsFull).toContain('# Complete Series & Plate Catalog');

        for (const page of getActiveProjectIds()) {
            expect(llms).toContain(`${SITE_ORIGIN}/${page}/`);
            expect(llmsFull).toContain(`${SITE_ORIGIN}/${page}/`);
        }

        expect(robots).toContain('Allow: /llms.txt');
        expect(robots).toContain('Disallow: /docs/');
        expect(robots).toContain('Disallow: /tests/');
        expect(robots).toContain('Disallow: /assets/img/p99/');
        expect(robots).toContain('User-agent: Google-Extended');
        expect(robots).toContain('User-agent: OAI-SearchBot');
    });

    test('scripts/seo.mjs unit helpers handle commentary hydration, CJK lang tagging, and multiline photo credits', () => {
        const nodeScript = `
            import {
                hydratePostContentSeo,
                extractGalleryImagesFromHtml,
                buildProjectStructuredDataScript,
                isNoindexHtml,
            } from './scripts/seo.mjs';

            const sampleHtml = \`
                <div align="center" class="image-container">
                    <div class="image-wrapper">
                        <picture>
                            <img src="/assets/img/p99/frame1.jpg" alt="Self portrait by @guest_lens" width="1200" height="800" />
                        </picture>
                        <span class="photo-credit"
                            >by <a href="https://www.instagram.com/guest_lens/">@guest_lens</a></span
                        >
                    </div>
                </div>
                <div align="center">
                    <picture>
                        <img src="/assets/img/p99/frame2.jpg" alt="Street photography by Zhuang Liu" width="1600" height="1067" />
                    </picture>
                </div>
                <blockquote><p>他的臉朝向過去</p></blockquote>
            \`;

            const hydrated = hydratePostContentSeo(sampleHtml, {
                'frame2.jpg': { subject: 'Fog over "Market" & Sutro' },
            });
            const images = extractGalleryImagesFromHtml(hydrated);
            const ldScript = buildProjectStructuredDataScript('p99', {
                navLabel: 'Synthetic Gallery',
                heading: 'SYNTHETIC GALLERY',
                description: 'Synthetic description',
                canonical: 'https://www.lyeutsaon.com/p99/',
                ogImage: 'https://www.lyeutsaon.com/assets/img/p99/frame1.jpg',
                postContent: hydrated,
            });
            console.log(JSON.stringify({
                hydrated,
                images,
                ldScript,
                noindexChecks: {
                    googlebotNoindex: isNoindexHtml('<meta name="googlebot" content="noindex" />'),
                    reversedAttrs: isNoindexHtml('<meta content="noindex, follow" name="robots">'),
                    indexable: isNoindexHtml('<meta name="robots" content="index, follow" />'),
                },
            }));
        `;

        const out = JSON.parse(
            execFileSync('node', ['--input-type=module', '-e', nodeScript], {
                cwd: ROOT_DIR,
                encoding: 'utf8',
            })
        );

        expect(out.hydrated).toContain('alt="Fog over &quot;Market&quot; &amp; Sutro"');
        expect(out.hydrated).toContain('<blockquote lang="zh-Hant">');
        expect(out.images).toHaveLength(2);
        expect(out.images[0].creditHandle).toBe('guest_lens');
        expect(out.images[1].alt).toBe('Fog over "Market" & Sutro');
        expect(out.noindexChecks).toEqual({
            googlebotNoindex: true,
            reversedAttrs: true,
            indexable: false,
        });
        const parsedLd = parseJsonLd(out.ldScript);
        const synGallery = parsedLd['@graph'].find((n) => n['@type'] === 'ImageGallery');
        expect(synGallery.inLanguage).toEqual(['en', 'zh-Hant']);
        expect(synGallery.associatedMedia[1].acquireLicensePage).toBe(`${SITE_ORIGIN}/`);
        expect(out.ldScript).toContain('Photo by @guest_lens');
    });
});
