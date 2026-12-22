/**
 * @jest-environment jsdom
 *
 * TDD Acceptance Test: Mobile Dock Click-to-Expand & Double-Click-to-Home
 * 1. On mobile, #nav on article pages is collapsed by default.
 * 2. Single click on the title toggles expansion of #nav.
 * 3. Double click on the title navigates back to the main page.
 * 4. Clicking outside #cont collapses the navigation.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../../');

describe('TDD: Mobile Dock Expand & Double-Click Navigation', () => {
    test('css/header.css collapses #nav on mobile by default and expands on #cont.is-expanded', () => {
        const headerCss = fs.readFileSync(path.join(ROOT_DIR, 'css/header.css'), 'utf8');

        expect(headerCss).toMatch(/#cont\s+#nav\s*\{[^}]*display:\s*none/);
        expect(headerCss).toMatch(/#cont\.is-expanded\s+#nav\s*\{[^}]*display:\s*table/);
    });

    test('expanded mobile dock occupies the full viewport and scrolls only the nav region, keeping the title fixed', () => {
        // On mobile, the expanded dock occupies the full viewport (bottom: 0,
        // height: 100dvh) and makes only the <nav> region scrollable so the
        // "Zhuang Liu" title bar never moves.
        for (const cssFile of ['css/header.css', 'css/main_style.css']) {
            const css = fs.readFileSync(path.join(ROOT_DIR, cssFile), 'utf8');
            const expandedRule = css.match(/#cont\.is-expanded\s*\{[^}]*\}/)?.[0] || '';
            const navRule = css.match(/#cont\.is-expanded\s+nav\s*\{[^}]*\}/)?.[0] || '';

            expect(expandedRule).toMatch(/bottom:\s*0/);
            expect(expandedRule).toMatch(/height:\s*100dvh/);
            expect(expandedRule).toMatch(/max-height:\s*100dvh/);
            expect(expandedRule).toMatch(/box-shadow:\s*none/);
            expect(navRule).toMatch(/overflow-y:\s*auto/);
            expect(navRule).toMatch(/min-height:\s*0/);
            expect(navRule).toMatch(/overscroll-behavior:\s*contain/);
            // The scroll container is the nav region, not the sheet itself
            expect(expandedRule).not.toMatch(/overflow-y:\s*auto/);
        }
    });

    test('mobile nav scroll container aligns top and bottom with the left border line of #nav', () => {
        for (const cssFile of ['css/header.css', 'css/main_style.css']) {
            const css = fs.readFileSync(path.join(ROOT_DIR, cssFile), 'utf8');
            const mobileStart = css.indexOf('@media screen and (max-width: 449px)');
            const mobileCss = css.slice(mobileStart);
            const navRule = mobileCss.match(/#cont\.is-expanded\s+nav\s*\{[^}]*\}/)?.[0] || '';
            const tableRule = mobileCss.match(/#cont\s+#nav\s*\{[^}]*\}/)?.[0] || '';

            expect(navRule).toMatch(/margin-top:\s*1\.5em/);
            expect(tableRule).toMatch(/margin-top:\s*0/);
            expect(tableRule).toMatch(/margin-bottom:\s*0/);
        }
    });

    test('expanded mobile dock suppresses the fixed banner and footer icon so article titles stay unobstructed', () => {
        // The expanded sheet can reach the bottom of the viewport where the
        // fixed mobile banner and footer icon sit; both stylesheets must hide
        // them while the dock is expanded.
        for (const cssFile of ['css/header.css', 'css/main_style.css']) {
            const css = fs.readFileSync(path.join(ROOT_DIR, cssFile), 'utf8');
            const suppressRule =
                css.match(
                    /body:has\(#cont\.is-expanded\)\s+\.mobile-banner[\s\S]*?\{[^}]*\}/
                )?.[0] || '';

            expect(suppressRule).toContain('footer a');
            expect(suppressRule).toContain('.project-footer a');
            expect(suppressRule).toMatch(/opacity:\s*0/);
            expect(suppressRule).toMatch(/visibility:\s*hidden/);
        }
    });

    test('mobile nav titles step down from the desktop 2em so long titles wrap less', () => {
        // Desktop keeps the golden 2em; the mobile (<450px) override drops to
        // 1.95em in both stylesheets so 6 long titles fit the expanded sheet.
        for (const cssFile of ['css/header.css', 'css/main_style.css']) {
            const css = fs.readFileSync(path.join(ROOT_DIR, cssFile), 'utf8');
            const mobileBlock =
                css.match(/@media screen and \(max-width: 449px\)[\s\S]*?\n\}/)?.[0] || '';

            expect(css).toMatch(/#nav\s+\.portfolio-link\s+a[\s\S]*?font-size:\s*2em/);
            expect(mobileBlock).toMatch(
                /#nav\s+\.portfolio-link\s+a:link[\s\S]*?font-size:\s*1\.95em/
            );
        }
    });

    test('on mobile: single click when collapsed expands; single click when expanded returns home; outside click collapses', () => {
        document.documentElement.innerHTML = `
            <div id="cont">
                <header id="site-header">
                    <h1 class="brand-title">
                        <a href="/" class="nav-back" data-page-transition><span>Zhuang Liu</span></a>
                    </h1>
                    <table id="nav"><tbody><tr><td><a href="/p1/">Link</a></td></tr></tbody></table>
                </header>
            </div>
        `;

        // Mock matchMedia for mobile (< 450px)
        const mockAddListener = jest.fn();
        const mockAddEventListener = jest.fn();
        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: mockAddListener,
            removeListener: jest.fn(),
            addEventListener: mockAddEventListener,
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const cont = document.getElementById('cont');
        const titleLink = document.querySelector('.brand-title a');
        expect(cont).toBeTruthy();
        expect(titleLink).toBeTruthy();

        // 1. Initial state: collapsed
        expect(cont.classList.contains('is-expanded')).toBe(false);

        // 2. Click when collapsed: expands dock and prevents navigation
        let navEventFired = false;
        window.addEventListener('mobile-dock:navigate', () => {
            navEventFired = true;
        });

        const firstClick = new MouseEvent('click', { bubbles: true, cancelable: true });
        titleLink.dispatchEvent(firstClick);

        expect(cont.classList.contains('is-expanded')).toBe(true);
        expect(firstClick.defaultPrevented).toBe(true);
        expect(navEventFired).toBe(false);

        // 3. Click when expanded: navigates to main page (href="/")
        let navigatedUrl = null;
        window.addEventListener('mobile-dock:navigate', (e) => {
            navigatedUrl = e.detail.url;
        });

        const secondClick = new MouseEvent('click', { bubbles: true, cancelable: true });
        titleLink.dispatchEvent(secondClick);

        expect(navigatedUrl).toBe('/');

        // 4. Outside click collapses when expanded
        cont.classList.add('is-expanded');
        document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(cont.classList.contains('is-expanded')).toBe(false);

        // 5. Tapping non-interactive empty space inside the full-viewport dock collapses it,
        // while tapping a nav link keeps it expanded for navigation
        cont.classList.add('is-expanded');
        const navLink = document.querySelector('#nav a');
        navLink.addEventListener('click', (e) => e.preventDefault());
        navLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(cont.classList.contains('is-expanded')).toBe(true);

        cont.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(cont.classList.contains('is-expanded')).toBe(false);
    });

    test('on desktop (>= 450px): single click returns to main page immediately', () => {
        document.documentElement.innerHTML = `
            <div id="cont">
                <header id="site-header">
                    <h1 class="brand-title">
                        <a href="/" class="nav-back" data-page-transition><span>Zhuang Liu</span></a>
                    </h1>
                    <table id="nav"><tbody><tr><td><a href="/p1/">Link</a></td></tr></tbody></table>
                </header>
            </div>
        `;

        // Mock matchMedia for desktop (>= 450px)
        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('min-width: 450px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const titleLink = document.querySelector('.brand-title a');
        const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });

        titleLink.dispatchEvent(clickEvent);

        // On desktop, the click is NOT intercepted as a dropdown toggle
        expect(clickEvent.defaultPrevented).toBe(false);
    });

    test('TDD: on mobile, top bar background is transparent when not expanded and 50% opacity backdrop blur applies when is-expanded', () => {
        const headerCss = fs.readFileSync(path.join(ROOT_DIR, 'css/header.css'), 'utf8');

        // #cont on mobile is transparent when not expanded
        expect(headerCss).toMatch(/#cont\s*\{[^}]*background:\s*transparent/);

        // #top-bar-bg is hidden on mobile (< 450px)
        expect(headerCss).toMatch(/#top-bar-bg\s*\{[^}]*display:\s*none/);

        // #cont.is-expanded covers safe-area with 50% opacity backdrop-filter
        expect(headerCss).toMatch(/#cont\.is-expanded\s*\{[^}]*backdrop-filter/);
        expect(headerCss).toMatch(
            /#cont\.is-expanded\s*\{[^}]*background:\s*rgba\(0,\s*0,\s*0,\s*0\.5\)/
        );
    });

    test('TDD: #cont does not shift title vertically when toggling is-expanded state', () => {
        const headerCss = fs.readFileSync(path.join(ROOT_DIR, 'css/header.css'), 'utf8');

        // On mobile, #cont and #cont.is-expanded must have padding: 0 so inner header padding is the single source of truth
        expect(headerCss).toMatch(/#cont\s*\{[^}]*padding(-top)?:\s*0/);
        expect(headerCss).toMatch(/#cont\.is-expanded\s*\{[^}]*padding(-top)?:\s*0/);
    });

    test('TDD: mobile title and social dock respect the top safe-area inset with a 16px minimum', () => {
        const headerCss = fs.readFileSync(path.join(ROOT_DIR, 'css/header.css'), 'utf8');
        const mainStyleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/main_style.css'), 'utf8');
        const headerMobileBlock =
            headerCss.match(/@media screen and \(max-width: 449px\)[\s\S]*?\n\}/)?.[0] || '';
        const mainMobileBlock =
            mainStyleCss.match(/@media screen and \(max-width: 449px\)[\s\S]*?\n\}/)?.[0] || '';

        [headerMobileBlock, mainMobileBlock].forEach((mobileBlock) => {
            expect(mobileBlock).toMatch(
                /\.social-icons-desktop\s*\{[^}]*top:\s*max\(16px,\s*env\(safe-area-inset-top,\s*16px\)\)\s*!important/
            );
        });
        expect(headerMobileBlock).toMatch(
            /#cont \.cont-inner,\s*#cont #site-header\s*\{[^}]*padding:\s*max\(16px,\s*env\(safe-area-inset-top,\s*16px\)\)\s+20px\s+16px\s*!important/
        );
        expect(mainMobileBlock).toMatch(
            /#main\s*\{[^}]*padding:\s*max\(16px,\s*env\(safe-area-inset-top,\s*16px\)\)\s+20px\s+16px\s*!important/
        );
    });

    test('TDD: css/main_style.css collapses #nav on mobile by default and expands on #cont.is-expanded', () => {
        const mainStyleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/main_style.css'), 'utf8');

        expect(mainStyleCss).toMatch(/#cont\s+#nav\s*\{[^}]*display:\s*none/);
        expect(mainStyleCss).toMatch(/#cont\.is-expanded\s+#nav\s*\{[^}]*display:\s*table/);
    });

    test('TDD: index.html loads js/mobile-dock.js and supports click to expand on mobile homepage', () => {
        const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');

        expect(indexHtml).toMatch(/<script\s+defer\s+src="js\/mobile-dock\.js"><\/script>/);
    });

    test('TDD: on mobile main page, #cont.is-expanded background transparency is 50% (rgba(0, 0, 0, 0.5))', () => {
        const mainStyleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/main_style.css'), 'utf8');

        // #cont.is-expanded on main page must have 50% opacity background (rgba(0, 0, 0, 0.5))
        expect(mainStyleCss).toMatch(
            /#cont\.is-expanded\s*\{[^}]*background:\s*rgba\(0,\s*0,\s*0,\s*0\.5\)/
        );
    });

    test('TDD: css/header.css and css/main_style.css define 10% opacity for #cont.is-scrolled-down:not(.is-expanded) title and social dock', () => {
        const headerCss = fs.readFileSync(path.join(ROOT_DIR, 'css/header.css'), 'utf8');
        const mainStyleCss = fs.readFileSync(path.join(ROOT_DIR, 'css/main_style.css'), 'utf8');

        expect(headerCss).toMatch(
            /#cont\.is-scrolled-down:not\(\.is-expanded\)\s+([^{]*)\{[^}]*opacity:\s*0\.1/
        );
        expect(mainStyleCss).toMatch(
            /#cont\.is-scrolled-down:not\(\.is-expanded\)\s+([^{]*)\{[^}]*opacity:\s*0\.1/
        );

        // Social icons container also dims to 0.1
        expect(headerCss).toMatch(
            /(\.is-scrolled-down[^{]*\.social-icons-desktop|body\.is-scrolled-down[^{]*\.social-icons-desktop)[^{]*\{[^}]*opacity:\s*0\.1/
        );
        expect(mainStyleCss).toMatch(
            /(\.is-scrolled-down[^{]*\.social-icons-desktop|body\.is-scrolled-down[^{]*\.social-icons-desktop)[^{]*\{[^}]*opacity:\s*0\.1/
        );

        // Right margin aligns at 20px matching article images
        expect(headerCss).toMatch(
            /\.social-icons-desktop\s*\{[^}]*right:\s*max\(20px,\s*env\(safe-area-inset-right,\s*20px\)\)/
        );
        expect(mainStyleCss).toMatch(
            /\.social-icons-desktop\s*\{[^}]*right:\s*max\(20px,\s*env\(safe-area-inset-right,\s*20px\)\)/
        );
    });

    test('TDD: mobile-dock.js dims title and social container on scroll down and restores opacity on scroll up, top, or bottom reach', () => {
        window.requestAnimationFrame = jest.fn();
        document.documentElement.innerHTML = `
            <div id="cont">
                <header id="site-header">
                    <h1 class="brand-title"><a href="/"><span>Zhuang Liu</span></a></h1>
                </header>
            </div>
            <div class="social-icons-container social-icons-desktop">
                <a href="https://instagram.com/lyeutsaon"><i class="fa fa-instagram"></i></a>
            </div>
        `;

        const mockAddListener = jest.fn();
        const mockAddEventListener = jest.fn();
        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: mockAddListener,
            removeListener: jest.fn(),
            addEventListener: mockAddEventListener,
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        // Mock window.scrollY and document height
        Object.defineProperty(window, 'innerHeight', {
            value: 800,
            writable: true,
            configurable: true,
        });
        Object.defineProperty(document.documentElement, 'scrollHeight', {
            value: 3000,
            writable: true,
            configurable: true,
        });
        window.scrollY = 0;

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const cont = document.getElementById('cont');
        const socialDock = document.querySelector('.social-icons-desktop');
        expect(socialDock).toBeTruthy();

        // 1. Initial state at top (scrollY = 0) -> not dimmed
        expect(cont.classList.contains('is-scrolled-down')).toBe(false);
        expect(document.body.classList.contains('is-scrolled-down')).toBe(false);

        // 2. Scroll down past threshold (scrollY = 200) -> dimmed
        window.scrollY = 200;
        window.dispatchEvent(new Event('scroll'));
        if (window.requestAnimationFrame && window.requestAnimationFrame.mock) {
            window.requestAnimationFrame.mock.calls.forEach((call) => call[0]());
            window.requestAnimationFrame.mockClear();
        }
        expect(cont.classList.contains('is-scrolled-down')).toBe(true);
        expect(document.body.classList.contains('is-scrolled-down')).toBe(true);

        // 3. Scroll up (scrollY = 150 < 200) -> restored
        window.scrollY = 150;
        window.dispatchEvent(new Event('scroll'));
        if (window.requestAnimationFrame && window.requestAnimationFrame.mock) {
            window.requestAnimationFrame.mock.calls.forEach((call) => call[0]());
            window.requestAnimationFrame.mockClear();
        }
        expect(cont.classList.contains('is-scrolled-down')).toBe(false);
        expect(document.body.classList.contains('is-scrolled-down')).toBe(false);

        // 4. Scroll down again -> dimmed
        window.scrollY = 500;
        window.dispatchEvent(new Event('scroll'));
        if (window.requestAnimationFrame && window.requestAnimationFrame.mock) {
            window.requestAnimationFrame.mock.calls.forEach((call) => call[0]());
            window.requestAnimationFrame.mockClear();
        }
        expect(cont.classList.contains('is-scrolled-down')).toBe(true);
        expect(document.body.classList.contains('is-scrolled-down')).toBe(true);

        // 5. Reach the bottom (scrollY = 2200, window.innerHeight = 800 -> 3000 = scrollHeight) -> restored
        window.scrollY = 2200;
        window.dispatchEvent(new Event('scroll'));
        if (window.requestAnimationFrame && window.requestAnimationFrame.mock) {
            window.requestAnimationFrame.mock.calls.forEach((call) => call[0]());
            window.requestAnimationFrame.mockClear();
        }
        expect(cont.classList.contains('is-scrolled-down')).toBe(false);
        expect(document.body.classList.contains('is-scrolled-down')).toBe(false);
    });

    test('TDD: expanding the mobile dock shows a top safe-area blur strip and nudges theme-color', () => {
        const originalRaf = window.requestAnimationFrame;
        window.requestAnimationFrame = jest.fn((cb) => cb());

        document.documentElement.innerHTML = `
            <head><meta name="theme-color" content="#000000" /></head>
            <body>
                <div id="cont">
                    <header id="site-header">
                        <h1 class="brand-title">
                            <a href="/" class="nav-back"><span>Zhuang Liu</span></a>
                        </h1>
                    </header>
                </div>
            </body>
        `;

        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const cont = document.getElementById('cont');
        const titleLink = document.querySelector('.brand-title a');
        const meta = document.querySelector('meta[name="theme-color"]');

        // The strip is created eagerly on mobile init, hidden until expanded.
        const blur = document.getElementById('safe-area-blur');
        expect(blur).toBeTruthy();
        expect(blur.classList.contains('is-visible')).toBe(false);

        titleLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

        expect(blur.classList.contains('is-visible')).toBe(true);
        expect(cont.classList.contains('is-expanded')).toBe(true);
        expect(meta.getAttribute('content')).toBe('#000000');

        titleLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(blur.classList.contains('is-visible')).toBe(false);

        window.requestAnimationFrame = originalRaf;
    });

    test('TDD: mobile dock expand works without a theme-color meta tag', () => {
        document.documentElement.innerHTML = `
            <div id="cont">
                <header id="site-header">
                    <h1 class="brand-title">
                        <a href="/" class="nav-back"><span>Zhuang Liu</span></a>
                    </h1>
                </header>
            </div>
        `;

        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const titleLink = document.querySelector('.brand-title a');
        expect(() =>
            titleLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        ).not.toThrow();
        expect(document.getElementById('safe-area-blur')).toBeTruthy();
    });

    test('TDD: mobile dock reuses an existing #safe-area-blur element', () => {
        document.documentElement.innerHTML = `
            <div id="safe-area-blur" data-existing="true"></div>
            <div id="cont">
                <header id="site-header">
                    <h1 class="brand-title">
                        <a href="/" class="nav-back"><span>Zhuang Liu</span></a>
                    </h1>
                </header>
            </div>
        `;

        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const titleLink = document.querySelector('.brand-title a');
        titleLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

        const blur = document.getElementById('safe-area-blur');
        expect(blur.getAttribute('data-existing')).toBe('true');
        expect(blur.classList.contains('is-visible')).toBe(true);
    });

    test('TDD: mobile dock fallback branches for matchMedia and document.body', () => {
        document.documentElement.innerHTML = `
            <div id="cont">
                <header id="site-header">
                    <h1 class="brand-title">
                        <a href="/" class="nav-back"><span>Zhuang Liu</span></a>
                    </h1>
                </header>
            </div>
        `;

        const originalMatchMedia = window.matchMedia;
        delete window.matchMedia;

        const initMobileDock = require('../../../js/mobile-dock.js').initMobileDock;
        require('../../../js/mobile-dock.js')._resetCache &&
            require('../../../js/mobile-dock.js')._resetCache();
        initMobileDock();

        const cont = document.getElementById('cont');
        cont.classList.add('is-scrolled-down');

        // Simulating scroll will processScroll and since no matchMedia, it will remove is-scrolled-down from cont.
        window.dispatchEvent(new Event('scroll'));
        // processScroll has a ticking requestAnimationFrame that needs to be fired
        if (window.requestAnimationFrame && window.requestAnimationFrame.mock) {
            window.requestAnimationFrame.mock.calls.forEach((call) => call[0]());
            window.requestAnimationFrame.mockClear();
        }
        expect(cont.classList.contains('is-scrolled-down')).toBe(false);

        window.matchMedia = originalMatchMedia;
    });

    test('on mobile home page: tap #1 expands dock, tap #2 navigates to /about/', () => {
        document.body.setAttribute('data-page-type', 'home');
        document.body.innerHTML = `
            <div id="cont">
                <main id="main">
                    <h1>
                        <a href="/about/" data-page-transition data-destination="about">
                            <span>Zhuang Liu</span>
                        </a>
                    </h1>
                    <nav><table id="nav"><tbody><tr><td><a href="./p1/">Project 1</a></td></tr></tbody></table></nav>
                </main>
            </div>
        `;

        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const mobileDock = require('../../../js/mobile-dock.js');
        mobileDock._resetCache && mobileDock._resetCache();
        mobileDock.initMobileDock();

        const cont = document.getElementById('cont');
        const titleLink = document.querySelector('#cont h1 a');
        let navigatedUrl = null;
        window.addEventListener('mobile-dock:navigate', (e) => {
            navigatedUrl = e.detail.url;
        });

        const firstClick = new MouseEvent('click', { bubbles: true, cancelable: true });
        titleLink.dispatchEvent(firstClick);
        expect(cont.classList.contains('is-expanded')).toBe(true);
        expect(firstClick.defaultPrevented).toBe(true);
        expect(navigatedUrl).toBeNull();

        const secondClick = new MouseEvent('click', { bubbles: true, cancelable: true });
        titleLink.dispatchEvent(secondClick);
        expect(cont.classList.contains('is-expanded')).toBe(false);
        expect(navigatedUrl).toBe('/about/');
    });

    test('on mobile: upward swipe closes expanded dock unless nav still has scroll room', () => {
        document.body.innerHTML = `
            <div id="cont" class="is-expanded">
                <main id="main">
                    <h1><a href="/about/"><span>Zhuang Liu</span></a></h1>
                    <nav><table id="nav"><tbody><tr><td><a href="./p1/">Project 1</a></td></tr></tbody></table></nav>
                </main>
            </div>
        `;

        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const mobileDock = require('../../../js/mobile-dock.js');
        mobileDock._resetCache && mobileDock._resetCache();
        mobileDock.initMobileDock();

        const cont = document.getElementById('cont');
        const titleLink = document.querySelector('#cont h1 a');
        const nav = document.querySelector('#cont nav');

        // 1. Touch inside scrollable nav that is NOT at bottom: upward swipe should keep dock open
        Object.defineProperty(nav, 'scrollHeight', { value: 500, configurable: true });
        Object.defineProperty(nav, 'clientHeight', { value: 300, configurable: true });
        Object.defineProperty(nav, 'scrollTop', { value: 0, configurable: true });

        nav.dispatchEvent(
            new TouchEvent('touchstart', {
                bubbles: true,
                touches: [{ clientX: 100, clientY: 250 }],
            })
        );
        nav.dispatchEvent(
            new TouchEvent('touchend', {
                bubbles: true,
                changedTouches: [{ clientX: 100, clientY: 150 }],
            })
        );
        expect(cont.classList.contains('is-expanded')).toBe(true);

        // 2. Touch on title/header area: upward swipe glides out and closes dock
        jest.useFakeTimers();
        titleLink.dispatchEvent(
            new TouchEvent('touchstart', {
                bubbles: true,
                touches: [{ clientX: 100, clientY: 200 }],
            })
        );
        titleLink.dispatchEvent(
            new TouchEvent('touchend', {
                bubbles: true,
                changedTouches: [{ clientX: 100, clientY: 120 }],
            })
        );
        jest.advanceTimersByTime(280);
        expect(cont.classList.contains('is-expanded')).toBe(false);
        expect(cont.style.transform).toBe('');
        jest.useRealTimers();
    });

    test('on mobile: upward drag applies damped pull and springs back if released before threshold', () => {
        jest.useFakeTimers();
        document.body.innerHTML = `
            <div id="cont" class="is-expanded">
                <main id="main">
                    <h1><a href="/about/"><span>Zhuang Liu</span></a></h1>
                    <nav><table id="nav"><tbody><tr><td><a href="./p1/">Project 1</a></td></tr></tbody></table></nav>
                </main>
            </div>
        `;

        window.matchMedia = jest.fn().mockImplementation((query) => ({
            matches: query.includes('max-width: 449px'),
            media: query,
            onchange: null,
            addListener: jest.fn(),
            removeListener: jest.fn(),
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
            dispatchEvent: jest.fn(),
        }));

        const mobileDock = require('../../../js/mobile-dock.js');
        mobileDock._resetCache && mobileDock._resetCache();
        mobileDock.initMobileDock();

        const cont = document.getElementById('cont');
        const titleLink = document.querySelector('#cont h1 a');

        titleLink.dispatchEvent(
            new TouchEvent('touchstart', {
                bubbles: true,
                touches: [{ clientX: 100, clientY: 200 }],
            })
        );
        // Drag up 16px (below 40px close threshold and low velocity after advancing time)
        jest.advanceTimersByTime(200);
        titleLink.dispatchEvent(
            new TouchEvent('touchmove', {
                bubbles: true,
                touches: [{ clientX: 100, clientY: 184 }],
            })
        );
        jest.advanceTimersByTime(16);
        expect(cont.style.transform).toMatch(/^translate3d\(0,\s*-\d+(\.\d+)?px,\s*0\)$/);

        titleLink.dispatchEvent(
            new TouchEvent('touchend', {
                bubbles: true,
                changedTouches: [{ clientX: 100, clientY: 184 }],
            })
        );
        // Springs back and stays expanded
        expect(cont.classList.contains('is-expanded')).toBe(true);
        expect(cont.style.transform).toBe('translate3d(0, 0, 0)');
        expect(cont.style.transition).toContain('cubic-bezier');

        jest.advanceTimersByTime(460);
        expect(cont.style.transform).toBe('');
        jest.useRealTimers();
    });
});
