/**
 * @jest-environment jsdom
 *
 * Acceptance test: ThumbHash blur placeholders are baked inline across all
 * gallery project pages (p1-p4) for instant 0ms Frame-0 rendering without
 * black box flashes, and homepage background container does not lock to ThumbHash.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../../');

const getProjectPages = () =>
    fs
        .readdirSync(ROOT_DIR, { withFileTypes: true })
        .filter(
            (d) =>
                d.isDirectory() &&
                /^p\d+$/i.test(d.name) &&
                !['p99', 'p98'].includes(d.name.toLowerCase()) &&
                fs.existsSync(path.join(ROOT_DIR, d.name, 'index.html'))
        )
        .map((d) => `${d.name}/index.html`)
        .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));

describe('ThumbHash consistency across project galleries and homepage', () => {
    const projectPages = getProjectPages();

    test('every gallery image has data-thumbhash and inline data URL background-image style', () => {
        projectPages.forEach((pagePath) => {
            const html = fs.readFileSync(path.join(ROOT_DIR, pagePath), 'utf8');
            document.body.innerHTML = html;

            const galleryImgs = Array.from(
                document.querySelectorAll(
                    'article picture img:not(.mobile-banner), .post-content picture img:not(.mobile-banner)'
                )
            );

            expect(galleryImgs.length).toBeGreaterThan(0);

            galleryImgs.forEach((img) => {
                const thumbhash = img.getAttribute('data-thumbhash');
                expect(thumbhash).toBeTruthy();
                expect(thumbhash.length).toBeGreaterThanOrEqual(20);

                const style = img.getAttribute('style') || '';
                expect(style).toContain("background-image: url('data:image/png;base64,");
                expect(style).toContain('background-size: cover');
            });
        });
    });

    test('homepage mimida container does not have data-thumbhash attribute', () => {
        const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
        document.body.innerHTML = html;

        const mimida = document.getElementById('mimida');
        expect(mimida).toBeTruthy();
        expect(mimida.getAttribute('data-thumbhash')).toBeNull();
    });

    test('homepage discovers one high-priority responsive photograph without a competing background', () => {
        const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
        const home = new window.DOMParser().parseFromString(html, 'text/html');
        const picture = home.querySelector('picture#mimida');
        expect(picture).not.toBeNull();
        const [portrait, landscape, webp] = picture.querySelectorAll('source');
        const base = '/assets/img/desktop_background';
        expect(portrait.type).toBe('image/avif');
        expect(portrait.media).toBe('(max-aspect-ratio: 1/2)');
        expect(portrait.srcset).toBe(base + '-portrait.avif');
        expect(landscape.type).toBe('image/avif');
        expect(landscape.srcset.replace(/\s+/g, ' ').trim()).toBe(
            base + '-1440.avif 1440w, ' + base + '.avif 2048w'
        );
        expect(landscape.sizes).toBe('max(100vw, 150vh)');
        expect(webp.type).toBe('image/webp');
        expect(webp.srcset).toBe(base + '.webp');
        const image = picture.querySelector('img');
        expect(image.getAttribute('src')).toBe(base + '.jpg');
        expect(image.getAttribute('fetchpriority')).toBe('high');
        expect(image.loading).not.toBe('lazy');
        expect(image.alt).toBe('');
        const preloads = [...home.querySelectorAll('link[rel="preload"][as="image"]')];
        expect(preloads).toHaveLength(2);
        expect(preloads[0].media).toBe(portrait.media);
        expect(preloads[0].getAttribute('href')).toBe(portrait.srcset);
        expect(preloads[1].media).toBe('(aspect-ratio > 1/2)');
        expect(preloads[1].getAttribute('imagesrcset').replace(/\s+/g, ' ').trim()).toBe(
            landscape.srcset.replace(/\s+/g, ' ').trim()
        );
        expect(preloads[1].getAttribute('imagesizes')).toBe(landscape.sizes);
        for (const preload of preloads) {
            expect(preload.type).toBe('image/avif');
            expect(preload.getAttribute('fetchpriority')).toBe('high');
        }
        expect(home.querySelector('script[src$="hover-preview.js"]')).toBeNull();
        const css = fs.readFileSync(path.join(ROOT_DIR, 'css/main_style.css'), 'utf8');
        expect(css).not.toContain('desktop_background');
        expect(css).toMatch(/#mimida img\s*\{[^}]*object-fit:\s*cover/);
    });
});
