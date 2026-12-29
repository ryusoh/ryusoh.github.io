/**
 * @jest-environment jsdom
 */

const fs = require('fs');
const path = require('path');
const { AssetPreloader } = require('../../js/preloader.js');

describe('AssetPreloader', () => {
    let preloader;
    const links = () => document.head.querySelectorAll('link[rel="preload"]');

    beforeEach(() => {
        window.history.replaceState({}, '', '/');
        document.head.innerHTML = '';
        document.body.innerHTML = `
            <a href="./p99/" data-destination="project">Test</a>
            <a href="/p98/" data-destination="project">Other</a>
            <a href="/p99/" data-destination="project">Duplicate</a>
            <a href="/about/" data-destination="about">About</a>`;
        Object.defineProperty(navigator, 'connection', {
            configurable: true,
            value: { effectiveType: '4g', saveData: false },
        });
        navigator.serviceWorker = {};
        preloader = new AssetPreloader();
        preloader.assetSets = {
            p99: ['/assets/img/p99/test1.jpg', '/assets/img/p99/test2.jpg'],
            p98: ['/assets/img/p98/test_sample.jpg'],
        };
    });

    afterEach(() => {
        document.body.innerHTML = '';
        document.head.innerHTML = '';
        window.history.replaceState({}, '', '/');
        delete navigator.serviceWorker;
        delete navigator.connection;
        jest.restoreAllMocks();
    });

    test.each(['load', 'pointerenter', 'focusin'])(
        'loads preview scripts in order once on %s',
        (event) => {
            document.body.dataset.pageType = 'home';
            const dock = document.createElement('div');
            dock.id = 'cont';
            document.body.append(dock);
            try {
                const state = jest
                    .spyOn(document, 'readyState', 'get')
                    .mockReturnValue('interactive');
                preloader.init();
                expect(document.head.querySelectorAll('script')).toHaveLength(0);
                (event === 'load' ? window : dock).dispatchEvent(new Event(event));
                window.dispatchEvent(new Event('load'));
                const scripts = [...document.head.querySelectorAll('script')];
                expect(scripts.map((script) => script.getAttribute('src'))).toEqual([
                    '/js/vendor/thumbhash.js',
                    '/js/thumbhash-init.js',
                    '/js/hover-preview.js',
                ]);
                expect(scripts.every((script) => script.async === false)).toBe(true);
                state.mockRestore();
            } finally {
                delete document.body.dataset.pageType;
            }
        }
    );

    test('prepares desktop hover effects during the full-size download without fetching gallery images', () => {
        const ratio = window.devicePixelRatio;
        window.devicePixelRatio = 2;
        document.body.dataset.pageType = 'home';
        try {
            jest.spyOn(document, 'readyState', 'get').mockReturnValue('interactive');
            jest.isolateModules(() => require('../../js/preloader.js'));
            expect(document.head.querySelectorAll('script')).toHaveLength(3);
            window.dispatchEvent(new Event('load'));
            expect(document.head.querySelectorAll('script')).toHaveLength(3);
            expect(links()).toHaveLength(0);
        } finally {
            window.devicePixelRatio = ratio;
            delete document.body.dataset.pageType;
        }
    });

    test('skips preview downloads on touch devices', () => {
        const original = window.matchMedia;
        window.matchMedia = jest.fn(() => ({ matches: true }));
        document.body.dataset.pageType = 'home';
        try {
            preloader.init();
            window.dispatchEvent(new Event('load'));
            expect(document.head.querySelectorAll('script')).toHaveLength(0);
        } finally {
            window.matchMedia = original;
            delete document.body.dataset.pageType;
        }
    });

    test.each(['mouseenter', 'focus', 'pointerdown'])(
        'only preloads the intended gallery hero on %s, once across repeated links',
        (event) => {
            window.requestIdleCallback = jest.fn((callback) => callback());
            try {
                preloader.init();
                window.dispatchEvent(new Event('load'));
                expect(links()).toHaveLength(0);
                const [first, , duplicate] = document.querySelectorAll('a');
                first.dispatchEvent(new Event(event));
                expect(links()).toHaveLength(1);
                duplicate.dispatchEvent(new Event('focus'));
                first.dispatchEvent(new Event('pointerdown'));
                expect(links()).toHaveLength(1);
                const [hero] = links();
                expect(hero.as).toBe('image');
                expect(hero.fetchPriority).toBe('low');
                expect(hero.type).toBe('image/avif');
                expect(hero.getAttribute('href')).toBe('/assets/img/p99/test1-768.avif');
                expect(hero.getAttribute('imagesrcset')).toBe(
                    '/assets/img/p99/test1-768.avif 768w, /assets/img/p99/test1-1200.avif 1200w, /assets/img/p99/test1.avif 2048w'
                );
                expect(hero.getAttribute('imagesizes')).toBe(
                    '(max-width: 750px) calc(100vw - 40px), 710px'
                );
            } finally {
                delete window.requestIdleCallback;
            }
        }
    );

    test.each(['/', '/about/', '/p99/', '/P99/index.html'])(
        'ignores unrelated links and excludes the current gallery at %s',
        (pathname) => {
            window.history.replaceState({}, '', pathname);
            preloader.init();
            const [, other, test, about] = document.querySelectorAll('a');
            about.focus();
            expect(links()).toHaveLength(0);
            test.focus();
            expect(links()).toHaveLength(pathname.toLowerCase().startsWith('/p99/') ? 0 : 1);
            other.focus();
            expect([...links()].at(-1).href).toContain('/assets/img/p98/test_sample-768.avif');
        }
    );

    test.each([
        { saveData: true, effectiveType: '4g' },
        { effectiveType: 'slow-2g' },
        { effectiveType: '2g' },
        { effectiveType: '3g' },
        undefined,
    ])('checks the current connection before speculating (%j)', (connection) => {
        preloader.init();
        Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
        document.querySelector('a').focus();
        expect(links()).toHaveLength(0);
    });

    test('skips speculation when service workers are unavailable', () => {
        delete navigator.serviceWorker;
        preloader.init();
        document.querySelector('a').focus();
        expect(links()).toHaveLength(0);
    });

    test('preloads the first image of each requested gallery and ignores unknown keys', () => {
        preloader.preloadAssets(['p99', 'missing', 'p98']);
        expect([...links()].map((link) => link.getAttribute('href'))).toEqual([
            '/assets/img/p99/test1-768.avif',
            '/assets/img/p98/test_sample-768.avif',
        ]);
    });

    test('preserves plain image URLs outside the galleries', () => {
        preloader.preloadImage('/test.jpg');
        expect(links()[0].getAttribute('href')).toBe('/test.jpg');
    });

    describe('asset set completeness regression', () => {
        test('every image directory has a non-empty asset set', () => {
            const preloader = new AssetPreloader();
            const dirs = Object.keys(preloader.imageDirectories);
            const sets = Object.keys(preloader.assetSets);

            dirs.forEach((key) => {
                expect(preloader.assetSets[key]).toBeDefined();
                expect(Array.isArray(preloader.assetSets[key])).toBe(true);
                expect(preloader.assetSets[key].length).toBeGreaterThan(0);
            });

            sets.forEach((key) => {
                expect(preloader.imageDirectories[key]).toBeDefined();
            });
        });

        test('all project pages on disk exist in preloader assetSets and directories', () => {
            const preloader = new AssetPreloader();
            const projectRoot = path.resolve(__dirname, '../..');
            const diskPages = fs
                .readdirSync(projectRoot)
                .filter(
                    (d) =>
                        /^p\d+$/i.test(d) &&
                        !['p99', 'p98'].includes(d.toLowerCase()) &&
                        fs.existsSync(path.join(projectRoot, d, 'index.html'))
                );

            diskPages.forEach((pageKey) => {
                expect(preloader.assetSets[pageKey]).toBeDefined();
                expect(preloader.imageDirectories[pageKey]).toBeDefined();
            });
        });

        test('asset set counts match actual <img> counts across all project pages', () => {
            const preloader = new AssetPreloader();
            const projectRoot = path.resolve(__dirname, '../..');

            Object.keys(preloader.assetSets).forEach((pageKey) => {
                const htmlPath = path.join(projectRoot, pageKey, 'index.html');
                const html = fs.readFileSync(htmlPath, 'utf8');
                // The shared mobile banner is not part of the per-page project asset set.
                const projectImgCount = (
                    html.match(/<img\b(?![^>]*class="[^"]*mobile-banner)/g) || []
                ).length;
                expect(preloader.assetSets[pageKey]).toHaveLength(projectImgCount);
            });
        });
    });
});
