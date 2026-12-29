/**
 * @jest-environment jsdom
 */

describe('js/hover-preview.js', () => {
    let mockMatchMedia;
    let mockFetch;

    const sampleP1Html = `
        <!doctype html>
        <html>
            <head><title>I TEAR UP THE BAY</title></head>
            <body>
                <header class="intro-header"><h1>I Tear Up the Bay When I Come Through</h1></header>
                <article>
                    <div class="post-content">
                        <img src="/assets/img/p1/DSCF4775.jpg" alt="Photo 1" />
                        <img src="/assets/img/p1/DSCF8974-2.jpg" alt="Photo 2" />
                        <img src="/assets/banners/banner.png" class="mobile-banner" alt="Banner" />
                    </div>
                </article>
            </body>
        </html>
    `;

    const sampleP2Html = `
        <!doctype html>
        <html>
            <head><title>I DO NOT CARE</title></head>
            <body>
                <header class="intro-header"><h1>I Do Not Care If We Go Down in History as Barbarians</h1></header>
                <article>
                    <div class="post-content">
                        <img src="/assets/img/p2/DSCF4295-2.JPG" alt="Photo P2" />
                    </div>
                </article>
            </body>
        </html>
    `;

    beforeEach(() => {
        jest.resetModules();
        jest.useFakeTimers();

        mockFetch = jest.fn().mockImplementation((url) => {
            const urlStr = String(url);
            if (urlStr.includes('p1')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    text: () => Promise.resolve(sampleP1Html),
                });
            }
            if (urlStr.includes('p2')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    text: () => Promise.resolve(sampleP2Html),
                });
            }
            if (urlStr.includes('error')) {
                return Promise.reject(new Error('Network error'));
            }
            return Promise.resolve({
                ok: false,
                status: 404,
                text: () => Promise.resolve('Not found'),
            });
        });
        global.fetch = mockFetch;

        document.body.innerHTML = `
            <div id="cont">
                <main id="main">
                    <nav aria-label="Portfolio projects">
                        <table id="nav">
                            <tbody>
                                <tr>
                                    <td class="portfolio-link">
                                        <a href="./p1/" data-page-transition data-destination="project">I Tear Up the Bay</a>
                                    </td>
                                </tr>
                                <tr>
                                    <td class="portfolio-link">
                                        <a href="./p2/" data-page-transition data-destination="project">I Do Not Care</a>
                                    </td>
                                </tr>
                                <tr>
                                    <td class="portfolio-link">
                                        <a href="./p3/" data-page-transition data-destination="project">Aerobatic Activities</a>
                                    </td>
                                </tr>
                                <tr>
                                    <td class="portfolio-link">
                                        <a href="./p4/" data-page-transition data-destination="project">Das Gespenst</a>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </nav>
                </main>
            </div>
            <div id="hover-carousel" class="hover-carousel" aria-hidden="true">
                <div class="hover-carousel-track"></div>
            </div>
        `;

        mockMatchMedia = jest.fn().mockImplementation((query) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));
        window.matchMedia = mockMatchMedia;
    });

    afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
        document.body.innerHTML = '';
        delete window.__HoverPreviewForTesting;
        delete global.fetch;
        jest.restoreAllMocks();
    });

    test('fetchProjectImages auto-fetches and parses images from page HTML', async () => {
        const { fetchProjectImages } = require('../../js/hover-preview.js');
        const data = await fetchProjectImages('./p1/');
        expect(data).toBeDefined();
        expect(data.images).toEqual([
            '/assets/img/p1/DSCF4775-768.webp',
            '/assets/img/p1/DSCF8974-2-768.webp',
        ]);
        expect(data.images).not.toContain('/assets/banners/banner.png');
        expect(data.title).toContain('I Tear Up the Bay');
    });

    test.each(['mouseenter', 'focus'])(
        'waits for %s and shares in-flight and cached previews',
        async (event) => {
            document.body.innerHTML = `
                <div class="portfolio-link">
                    <a href="/p99/">Test</a>
                    <a href="/p98/">Another project</a>
                </div>`;
            mockFetch.mockResolvedValueOnce({
                ok: true,
                text: async () => '<article><img src="/assets/img/p99/test1.jpg"></article>',
            });
            const { fetchProjectImages } = require('../../js/hover-preview.js');
            expect(mockFetch).not.toHaveBeenCalled();
            const link = document.querySelector('a');
            link.dispatchEvent(new Event(event));
            expect(mockFetch).toHaveBeenCalledTimes(1);
            expect(mockFetch.mock.calls[0][0]).toBe('/p99/');
            await fetchProjectImages('/p99/');
            const img = document.querySelector('#hover-carousel img');
            expect(img.getAttribute('src')).toBe('/assets/img/p99/test1-768.webp');
            await fetchProjectImages('/p99/');
            expect(mockFetch).toHaveBeenCalledTimes(1);
        }
    );

    test('handles keyboard focus that arrived while the preview script was loading', () => {
        document.body.innerHTML = '<div class="portfolio-link"><a href="/p99/">Test</a></div>';
        const link = document.querySelector('a');
        link.dataset.preview = JSON.stringify([['/assets/img/p99/test1.jpg', '']]);
        link.focus();
        require('../../js/hover-preview.js');
        expect(document.querySelector('#hover-carousel img')?.getAttribute('src')).toBe(
            '/assets/img/p99/test1-768.webp'
        );
        expect(mockFetch).not.toHaveBeenCalled();
    });

    test('uses the inline preview immediately and only loads thumbnails near the carousel', () => {
        const observe = jest.fn();
        const unobserve = jest.fn();
        const disconnect = jest.fn();
        let onIntersection;
        const originalObserver = window.IntersectionObserver;
        window.IntersectionObserver = jest.fn((callback) => {
            onIntersection = callback;
            return { observe, unobserve, disconnect };
        });
        try {
            document.body.innerHTML = '<div class="portfolio-link"><a href="./p99/">Test</a></div>';
            const link = document.querySelector('a');
            const hash = '1QcSHQRnh493V4dIh4eXh1UB';
            link.dataset.preview = JSON.stringify([
                ['/assets/img/p99/test1.jpg', hash],
                ['/assets/img/p99/test2.jpg', ''],
                ['/assets/img/p99/test3.jpg', hash],
            ]);
            require('../../js/hover-preview.js');
            expect(document.querySelector('#hover-carousel img')).toBeNull();
            link.focus();
            expect(mockFetch).not.toHaveBeenCalled();
            const images = document.querySelectorAll('#hover-carousel img');
            expect(images).toHaveLength(6);
            expect(images[0].getAttribute('src')).toBe('/assets/img/p99/test1-768.webp');
            expect(images[0].dataset.thumbhash).toBe(hash);
            const offscreen = images[4];
            expect(observe).toHaveBeenCalledWith(offscreen);
            expect(offscreen.getAttribute('fetchpriority')).toBe('low');
            expect(images[5].hasAttribute('data-thumbhash')).toBe(false);
            onIntersection([{ target: offscreen, isIntersecting: false }]);
            expect(offscreen.hasAttribute('src')).toBe(false);
            onIntersection([{ target: offscreen, isIntersecting: true }]);
            expect(offscreen.getAttribute('src')).toBe('/assets/img/p99/test2-768.webp');
            expect(unobserve).toHaveBeenCalledWith(offscreen);
            onIntersection([{ target: images[5], isIntersecting: true }]);
            expect(images[5].dataset.thumbhash).toBe(hash);
            link.blur();
            jest.advanceTimersByTime(250);
            expect(disconnect).toHaveBeenCalled();
        } finally {
            window.IntersectionObserver = originalObserver;
        }
    });

    test('a late fallback response cannot replace the active inline preview', async () => {
        document.body.innerHTML = `
            <div class="portfolio-link">
                <a href="/p98/" data-preview="broken">Fallback</a>
                <a href="/p99/" data-preview='[["/assets/img/p99/test1.jpg",""]]'>Test</a>
            </div>`;
        mockFetch.mockResolvedValueOnce({
            ok: true,
            text: async () => '<article><img src="/assets/img/p98/other.jpg"></article>',
        });
        const { fetchProjectImages } = require('../../js/hover-preview.js');
        const [fallback, current] = document.querySelectorAll('a');
        current.focus();
        fallback.focus();
        expect(document.querySelector('#hover-carousel a')).toBeNull();
        current.focus();
        await fetchProjectImages('/p98/');
        expect(mockFetch).toHaveBeenCalledTimes(1);
        expect(document.querySelector('#hover-carousel a').getAttribute('href')).toBe('/p99/');
    });

    test('fetchProjectImages handles fetch failure gracefully', async () => {
        const { fetchProjectImages } = require('../../js/hover-preview.js');
        const notFound = await fetchProjectImages('./404/');
        expect(notFound).toBeNull();

        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const networkErr = await fetchProjectImages('./error/');
        expect(networkErr).toBeNull();
        expect(warnSpy).toHaveBeenCalledWith(
            '[HoverPreview] Project HTML fetch failed:',
            expect.any(Error)
        );
        warnSpy.mockRestore();
    });

    test('extractProjectId correctly identifies project IDs', () => {
        const { extractProjectId } = require('../../js/hover-preview.js');
        expect(extractProjectId('./p1/')).toBe('p1');
        expect(extractProjectId('/p2/index.html')).toBe('p2');
        expect(extractProjectId('https://example.com/p3/')).toBe('p3');
        expect(extractProjectId('P4')).toBe('p4');
        expect(extractProjectId('')).toBeNull();
        expect(extractProjectId(null)).toBeNull();
        expect(extractProjectId(undefined)).toBeNull();
        expect(extractProjectId('/other/page')).toBeNull();
    });

    test('toThumbnailUrl converts gallery paths to 768w webp variants', () => {
        const { toThumbnailUrl } = require('../../js/hover-preview.js');
        expect(toThumbnailUrl('/assets/img/p1/DSCF4775.jpg')).toBe(
            '/assets/img/p1/DSCF4775-768.webp'
        );
        expect(toThumbnailUrl('/assets/img/p2/PHOTO.JPG')).toBe('/assets/img/p2/PHOTO-768.webp');
        expect(toThumbnailUrl('/assets/img/p3/sample.png')).toBe('/assets/img/p3/sample-768.webp');
        expect(toThumbnailUrl('/assets/img/p1/already-768.webp')).toBe(
            '/assets/img/p1/already-768.webp'
        );
        expect(toThumbnailUrl('/other/dir/img.jpg')).toBe('/other/dir/img.jpg');
        expect(toThumbnailUrl(null)).toBeNull();
        expect(toThumbnailUrl(undefined)).toBeNull();
    });

    test('isMobileOrTouch correctly checks media queries', () => {
        const { isMobileOrTouch } = require('../../js/hover-preview.js');
        window.__HoverPreviewForTesting._resetCache();
        expect(isMobileOrTouch()).toBe(false);

        window.__HoverPreviewForTesting._resetCache();
        mockMatchMedia.mockImplementation((query) => {
            if (query === '(max-width: 449px)') {
                return { matches: true };
            }
            return { matches: false };
        });
        expect(isMobileOrTouch()).toBe(true);

        window.__HoverPreviewForTesting._resetCache();
        mockMatchMedia.mockImplementation((query) => {
            if (query === '(hover: none)') {
                return { matches: true };
            }
            return { matches: false };
        });
        expect(isMobileOrTouch()).toBe(true);
    });

    test('isMobileOrTouch returns false if matchMedia is unavailable', () => {
        const originalMatchMedia = window.matchMedia;
        delete window.matchMedia;
        const { isMobileOrTouch } = require('../../js/hover-preview.js');
        expect(isMobileOrTouch()).toBe(false);
        window.matchMedia = originalMatchMedia;
    });

    test('does not fetch hidden hover previews on touch devices', () => {
        mockMatchMedia.mockImplementation((query) => ({
            matches: query === '(hover: none)',
            media: query,
        }));
        const { initHoverPreview } = require('../../js/hover-preview.js');

        initHoverPreview();

        expect(mockFetch).not.toHaveBeenCalled();
    });

    test('creates hover-carousel elements if missing in DOM', () => {
        document.body.innerHTML = '<div id="cont"></div>';
        const {
            initHoverPreview,
            getCarouselEl,
            getTrackEl,
        } = require('../../js/hover-preview.js');
        initHoverPreview();

        const carouselEl = getCarouselEl();
        const trackEl = getTrackEl();
        expect(carouselEl).not.toBeNull();
        expect(trackEl).not.toBeNull();
        expect(carouselEl.id).toBe('hover-carousel');
    });

    test('creates hover-carousel attached to body if #cont is absent', () => {
        document.body.innerHTML = '';
        const { initHoverPreview, getCarouselEl } = require('../../js/hover-preview.js');
        initHoverPreview();
        expect(getCarouselEl()).not.toBeNull();
        expect(document.body.contains(getCarouselEl())).toBe(true);
    });

    test('shows preview on link mouseenter and focus with auto-fetched images', async () => {
        const {
            getCarouselEl,
            getActiveProjectId,
            getTrackEl,
            fetchProjectImages,
        } = require('../../js/hover-preview.js');

        const p1Link = document.querySelector('a[href="./p1/"]');
        const carouselEl = getCarouselEl();
        const trackEl = getTrackEl();

        await fetchProjectImages('./p1/');
        p1Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

        expect(carouselEl.classList.contains('is-active')).toBe(true);
        expect(carouselEl.getAttribute('aria-hidden')).toBe('false');
        expect(getActiveProjectId()).toBe('p1');
        expect(trackEl.children.length).toBeGreaterThan(0);

        const firstImg = trackEl.querySelector('img');
        expect(firstImg.getAttribute('src')).toBe('/assets/img/p1/DSCF4775-768.webp');
        expect(firstImg.getAttribute('loading')).toBe('eager');
    });

    test('switching between project links updates thumbnails without closing', async () => {
        const {
            getActiveProjectId,
            getTrackEl,
            fetchProjectImages,
        } = require('../../js/hover-preview.js');

        const p1Link = document.querySelector('a[href="./p1/"]');
        const p2Link = document.querySelector('a[href="./p2/"]');
        const trackEl = getTrackEl();

        await fetchProjectImages('./p1/');
        await fetchProjectImages('./p2/');

        p1Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        expect(getActiveProjectId()).toBe('p1');
        const p1Html = trackEl.innerHTML;

        p2Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        expect(getActiveProjectId()).toBe('p2');
        expect(trackEl.innerHTML).not.toBe(p1Html);

        // Hovering same project again does not re-render
        p2Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        expect(getActiveProjectId()).toBe('p2');
    });

    test('schedules hide on link mouseleave and hides after timer', () => {
        const {
            getCarouselEl,
            getActiveProjectId,
            initHoverPreview,
        } = require('../../js/hover-preview.js');
        initHoverPreview();

        const p1Link = document.querySelector('a[href="./p1/"]');
        const carouselEl = getCarouselEl();

        p1Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        expect(carouselEl.classList.contains('is-active')).toBe(true);

        p1Link.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
        expect(carouselEl.classList.contains('is-active')).toBe(true);

        jest.advanceTimersByTime(250);
        expect(carouselEl.classList.contains('is-active')).toBe(false);
        expect(carouselEl.getAttribute('aria-hidden')).toBe('true');
        expect(getActiveProjectId()).toBeNull();
    });

    test('focus and blur on link toggle preview', () => {
        const { getCarouselEl, initHoverPreview } = require('../../js/hover-preview.js');
        initHoverPreview();

        const p1Link = document.querySelector('a[href="./p1/"]');
        const carouselEl = getCarouselEl();

        p1Link.dispatchEvent(new Event('focus'));
        expect(carouselEl.classList.contains('is-active')).toBe(true);

        p1Link.dispatchEvent(new Event('blur'));
        jest.advanceTimersByTime(250);
        expect(carouselEl.classList.contains('is-active')).toBe(false);
    });

    test('hovering over the carousel container cancels hide and pauses drift', () => {
        const {
            getCarouselEl,
            getIsPaused,
            initHoverPreview,
        } = require('../../js/hover-preview.js');
        initHoverPreview();

        const p1Link = document.querySelector('a[href="./p1/"]');
        const carouselEl = getCarouselEl();

        p1Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        p1Link.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));

        // Before timer expires, enter carousel container
        carouselEl.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        expect(getIsPaused()).toBe(true);

        jest.advanceTimersByTime(300);
        expect(carouselEl.classList.contains('is-active')).toBe(true);

        // Leaving carousel container resumes pause and schedules hide
        carouselEl.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
        expect(getIsPaused()).toBe(false);

        jest.advanceTimersByTime(250);
        expect(carouselEl.classList.contains('is-active')).toBe(false);
    });

    test('wheel event scrolls track and wraps around', async () => {
        const {
            setScrollPos,
            getScrollPos,
            getTrackEl,
            measureTrack,
            initHoverPreview,
        } = require('../../js/hover-preview.js');
        initHoverPreview();

        const p1Link = document.querySelector('a[href="./p1/"]');
        p1Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        await Promise.resolve();
        await Promise.resolve();

        const carouselEl = document.getElementById('hover-carousel');
        const trackEl = getTrackEl();

        Object.defineProperty(trackEl, 'scrollHeight', { value: 1000, configurable: true });
        for (let i = 0; i < trackEl.children.length; i++) {
            Object.defineProperty(trackEl.children[i], 'offsetHeight', {
                value: 100,
                configurable: true,
            });
        }
        measureTrack();

        const wheelEvent = new Event('wheel', { bubbles: true, cancelable: true });
        Object.defineProperty(wheelEvent, 'deltaY', { value: 50 });

        carouselEl.dispatchEvent(wheelEvent);
        expect(getScrollPos()).toBeGreaterThan(0);

        // Scroll positive past singleSetHeight
        const wheelLargeEvent = new Event('wheel', { bubbles: true, cancelable: true });
        Object.defineProperty(wheelLargeEvent, 'deltaY', { value: 3000 });
        carouselEl.dispatchEvent(wheelLargeEvent);
        expect(getScrollPos()).toBeGreaterThan(0);

        // Scroll negative (upwards) wraps around
        setScrollPos(10);
        const wheelUpEvent = new Event('wheel', { bubbles: true, cancelable: true });
        Object.defineProperty(wheelUpEvent, 'deltaY', { value: -100 });
        carouselEl.dispatchEvent(wheelUpEvent);
        expect(getScrollPos()).toBeGreaterThan(0);
    });

    test('wheel event does nothing if singleSetHeight is 0', () => {
        const { getScrollPos } = require('../../js/hover-preview.js');
        const carouselEl = document.getElementById('hover-carousel');
        const wheelEvent = new Event('wheel', { bubbles: true, cancelable: true });
        Object.defineProperty(wheelEvent, 'deltaY', { value: 50 });
        carouselEl.dispatchEvent(wheelEvent);
        expect(getScrollPos()).toBe(0);
    });

    test('drift loop advances scroll position when unpaused', async () => {
        const {
            updateDrift,
            getScrollPos,
            setScrollPos,
            measureTrack,
            getTrackEl,
            setIsPaused,
            initHoverPreview,
        } = require('../../js/hover-preview.js');
        initHoverPreview();

        const p1Link = document.querySelector('a[href="./p1/"]');
        p1Link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        await Promise.resolve();
        await Promise.resolve();

        const trackEl = getTrackEl();
        Object.defineProperty(trackEl, 'scrollHeight', { value: 200, configurable: true });
        for (let i = 0; i < trackEl.children.length; i++) {
            Object.defineProperty(trackEl.children[i], 'offsetHeight', {
                value: 50,
                configurable: true,
            });
        }
        measureTrack();

        setScrollPos(10);
        setIsPaused(false);
        updateDrift();
        expect(getScrollPos()).toBe(10.5);

        // Wrap around test
        setScrollPos(2000);
        updateDrift();
        expect(getScrollPos()).toBeLessThan(2000);
    });

    test('stopDrift cancels animation frame', () => {
        const { startDrift, stopDrift } = require('../../js/hover-preview.js');
        const spyCancel = jest.spyOn(window, 'cancelAnimationFrame');
        startDrift();
        stopDrift();
        expect(spyCancel).toHaveBeenCalled();
    });

    test('showPreview returns early on mobile / touch devices', () => {
        mockMatchMedia.mockReturnValue({ matches: true });
        const { showPreview, getCarouselEl } = require('../../js/hover-preview.js');
        showPreview('p1', './p1/');
        expect(getCarouselEl()).toBeNull();
        expect(mockFetch).not.toHaveBeenCalled();
    });

    test('DOMContentLoaded event listener initializes preview if readyState is loading', () => {
        let domReadyCb = null;
        jest.spyOn(document, 'addEventListener').mockImplementation((event, fn) => {
            if (event === 'DOMContentLoaded') {
                domReadyCb = fn;
            }
        });
        Object.defineProperty(document, 'readyState', { value: 'loading', configurable: true });

        require('../../js/hover-preview.js');
        expect(domReadyCb).toBeInstanceOf(Function);
        domReadyCb();

        Object.defineProperty(document, 'readyState', { value: 'complete', configurable: true });
    });

    test('measureTrack handles null trackEl and 0/1 children', () => {
        const { measureTrack, getTrackEl } = require('../../js/hover-preview.js');
        const trackEl = getTrackEl();

        // 0 children
        trackEl.innerHTML = '';
        measureTrack();

        // 1 child
        trackEl.innerHTML = '<div></div>';
        measureTrack();
    });

    test('renderProjectThumbnails handles empty data gracefully', () => {
        const { renderProjectThumbnails } = require('../../js/hover-preview.js');
        expect(() => {
            renderProjectThumbnails({ url: './p1/', title: 'Test', images: [] });
        }).not.toThrow();
    });

    test('renderProjectThumbnails clears previous elements without innerHTML', () => {
        const { renderProjectThumbnails, getTrackEl } = require('../../js/hover-preview.js');
        const trackEl = getTrackEl();
        const dummyChild = document.createElement('div');
        dummyChild.className = 'dummy-child';
        trackEl.appendChild(dummyChild);

        renderProjectThumbnails({ url: './p1/', title: 'Test', images: ['/test.jpg'] });
        expect(trackEl.querySelector('.dummy-child')).toBeNull();
    });

    test('scheduleHide and cancelHide clear active timers properly', () => {
        const {
            scheduleHide,
            cancelHide,
            showPreview,
            getCarouselEl,
            initHoverPreview,
        } = require('../../js/hover-preview.js');
        initHoverPreview();

        scheduleHide(100);
        scheduleHide(200); // clears previous timer
        cancelHide();

        // Calling showPreview when timer is active clears timer
        scheduleHide(300);
        showPreview('p1', './p1/');
        expect(getCarouselEl().classList.contains('is-active')).toBe(true);
    });

    test('prefetchImage pre-decodes images using Image.decode()', async () => {
        const { prefetchImage } = require('../../js/hover-preview.js');
        const mockDecode = jest.fn().mockResolvedValue(undefined);
        const originalImage = window.Image;
        // @ts-ignore
        window.Image = class {
            constructor() {
                this.src = '';
                this.decode = mockDecode;
            }
        };

        prefetchImage('/assets/img/p1/DSCF4775.jpg');
        expect(mockDecode).toHaveBeenCalled();

        window.Image = originalImage;
    });

    test('renderProjectThumbnails adds is-loaded class on image load event or completion', () => {
        const { renderProjectThumbnails, getTrackEl } = require('../../js/hover-preview.js');
        renderProjectThumbnails({
            url: './p1/',
            title: 'Test',
            images: ['/img1.jpg', '/img2.jpg'],
        });

        const trackEl = getTrackEl();
        const imgs = trackEl.querySelectorAll('img');
        expect(imgs.length).toBe(4);

        // Simulate load event
        imgs[0].dispatchEvent(new Event('load'));
        expect(imgs[0].classList.contains('is-loaded')).toBe(true);

        // Test with mock complete images
        jest.spyOn(document, 'createElement').mockImplementationOnce((tagName) => {
            const el = document.createElementNS('http://www.w3.org/1999/xhtml', tagName);
            if (tagName === 'img') {
                Object.defineProperty(el, 'complete', { value: true, configurable: true });
                Object.defineProperty(el, 'naturalWidth', { value: 100, configurable: true });
            }
            return el;
        });
        renderProjectThumbnails({
            url: './p1/',
            title: 'Test',
            images: ['/img1.jpg'],
        });
    });

    test('skips links with no matching project id during init', () => {
        document.body.innerHTML = `
            <div id="cont">
                <nav>
                    <div class="portfolio-link">
                        <a href="/about/">About</a>
                    </div>
                </nav>
            </div>
            <div id="hover-carousel"><div class="hover-carousel-track"></div></div>
        `;
        const { initHoverPreview } = require('../../js/hover-preview.js');
        expect(() => {
            initHoverPreview();
        }).not.toThrow();
    });

    test('extracts data-thumbhash and calls ThumbHashInit on rendered carousel items', () => {
        const mockInit = jest.fn();
        window.ThumbHashInit = { init: mockInit };

        const {
            parseProjectHtml,
            renderProjectThumbnails,
            getTrackEl,
        } = require('../../js/hover-preview.js');

        const html = `
            <html><body>
                <header><h1>Test Project</h1></header>
                <article>
                    <img src="/img1.jpg" data-thumbhash="1QcSHQRnh493V4dIh4eXh1UB" alt="1" />
                    <img src="/img2.jpg" alt="2" />
                </article>
            </body></html>
        `;

        const parsed = parseProjectHtml(html, '/test/');
        expect(parsed).toBeDefined();
        expect(parsed.images).toEqual(['/img1.jpg', '/img2.jpg']);
        expect(parsed.thumbhashes).toEqual(['1QcSHQRnh493V4dIh4eXh1UB', '']);

        renderProjectThumbnails(parsed);
        const trackEl = getTrackEl();
        const imgs = trackEl.querySelectorAll('img');
        expect(imgs[0].getAttribute('data-thumbhash')).toBe('1QcSHQRnh493V4dIh4eXh1UB');
        expect(imgs[1].getAttribute('data-thumbhash')).toBeNull();
        expect(mockInit).toHaveBeenCalledWith(trackEl);

        delete window.ThumbHashInit;
    });

    test('prefetchImage warns on decode error and abortController works', async () => {
        jest.useFakeTimers();
        const { prefetchImage, fetchProjectImages } = require('../../js/hover-preview.js');

        // Mock image decode failure
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const originalImage = window.Image;
        const originalFetch = window.fetch;
        try {
            window.Image = class {
                constructor() {
                    this.src = '';
                    this.decode = jest.fn().mockRejectedValue(new Error('decode boom'));
                }
            };

            prefetchImage('/test.jpg');
            // wait for the catch to run
            await Promise.resolve();
            await Promise.resolve();
            expect(warnSpy).toHaveBeenCalledWith(
                '[HoverPreview] Image decode prefetch failed:',
                expect.any(Error)
            );

            // Mock fetch timeout
            let abortControllerSignal;
            window.fetch = jest.fn((url, options) => {
                if (options && options.signal) {
                    abortControllerSignal = options.signal;
                    return new Promise((resolve, reject) => {
                        options.signal.addEventListener('abort', () => reject(new Error('abort')));
                    });
                }
                return new Promise(() => {}); // never resolves
            });

            const fetchPromise = fetchProjectImages('/timeout/');
            jest.advanceTimersByTime(5000); // trigger abort

            // The fetch promise should reject due to abort, but the code swallows errors, returning null
            const res = await fetchPromise;
            expect(res).toBeNull();
            expect(abortControllerSignal.aborted).toBe(true);
            expect(warnSpy).toHaveBeenCalledWith(
                '[HoverPreview] Project HTML fetch failed:',
                expect.any(Error)
            );
        } finally {
            window.Image = originalImage;
            window.fetch = originalFetch;
            warnSpy.mockRestore();
            jest.useRealTimers();
        }
    });
});
