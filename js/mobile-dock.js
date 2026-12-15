/**
 * js/mobile-dock.js
 * Controls mobile header dock interactions:
 * - On desktop (>= 450px): single click returns to main page immediately.
 * - On mobile (< 450px):
 *   1. Single click when collapsed: expands dropdown navigation.
 *   2. Single click when expanded: navigates to the title link (/about/ on home, / elsewhere).
 *   3. Outside click or upward swipe: collapses the dock.
 */

(function () {
    'use strict';

    /** @type {MediaQueryList | null} */
    let mobileMediaQuery = null;

    /**
     * Bolt Optimization:
     * - What: Cache `MediaQueryList` object from `window.matchMedia`.
     * - Why: Calling `window.matchMedia` repeatedly incurs unnecessary main-thread parsing and garbage collection overhead during high-frequency scroll events.
     * - Impact: Eliminates main-thread re-evaluation for subsequent checks in `processScroll`.
     */
    function isMobile() {
        if (typeof window === 'undefined' || !window.matchMedia) {
            return false;
        }
        if (mobileMediaQuery === null) {
            mobileMediaQuery = window.matchMedia('(max-width: 449px)');
        }
        return mobileMediaQuery ? mobileMediaQuery.matches : false;
    }

    function getSafeAreaBlur() {
        if (typeof document === 'undefined') {
            return null;
        }
        let el = document.getElementById('safe-area-blur');
        if (!el) {
            el = document.createElement('div');
            el.id = 'safe-area-blur';
            el.setAttribute('aria-hidden', 'true');
            document.body.appendChild(el);
        }
        return el;
    }

    function forceSafariToolbarResample() {
        if (typeof document === 'undefined') {
            return;
        }
        const meta = document.querySelector('meta[name="theme-color"]');
        if (!meta) {
            return;
        }
        const original = meta.getAttribute('content') || '#000000';
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(function () {
                meta.setAttribute('content', original + 'fe');
                window.requestAnimationFrame(function () {
                    meta.setAttribute('content', original);
                });
            });
        }
    }

    const SWIPE_CLOSE_THRESHOLD_PX = 40;
    const SWIPE_MAX_PULL_PX = 110;
    const SWIPE_VELOCITY_THRESHOLD = 0.45;
    const SWIPE_SPRING_TRANSITION =
        'transform 0.42s cubic-bezier(0.22, 1.22, 0.36, 1), opacity 0.28s ease-out';
    const SWIPE_DISMISS_TRANSITION =
        'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease-out';

    /**
     * @returns {boolean}
     */
    function prefersReducedMotion() {
        return Boolean(
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        );
    }

    /**
     * Asymptotic rubber-band curve (no hard cliff).
     * @param {number} deltaY
     * @returns {number}
     */
    function computeRubberBandOffset(deltaY) {
        if (deltaY <= 0) {
            return 0;
        }
        return (SWIPE_MAX_PULL_PX * deltaY) / (deltaY + SWIPE_MAX_PULL_PX * 1.35);
    }

    /**
     * @param {HTMLElement} cont
     */
    function clearSwipeInlineStyles(cont) {
        cont.style.transition = '';
        cont.style.transform = '';
        cont.style.opacity = '';
        cont.style.willChange = '';
    }

    /**
     * @param {HTMLElement} cont
     * @param {number} durationMs
     * @param {() => void} onDone
     * @returns {() => void}
     */
    function awaitDockTransition(cont, durationMs, onDone) {
        let settled = false;
        let timerId = 0;

        /** @param {Event} [event] */
        function finish(event) {
            if (settled) {
                return;
            }
            if (event && event.target !== cont) {
                return;
            }
            settled = true;
            cont.removeEventListener('transitionend', finish);
            clearTimeout(timerId);
            onDone();
        }

        cont.addEventListener('transitionend', finish);
        timerId = setTimeout(function () {
            finish();
        }, durationMs);

        return function cancel() {
            if (settled) {
                return;
            }
            settled = true;
            cont.removeEventListener('transitionend', finish);
            clearTimeout(timerId);
        };
    }

    /**
     * @param {HTMLElement} cont
     * @returns {() => void}
     */
    function springBackDock(cont) {
        if (prefersReducedMotion()) {
            clearSwipeInlineStyles(cont);
            return function () {};
        }
        cont.style.transition = SWIPE_SPRING_TRANSITION;
        cont.style.transform = 'translate3d(0, 0, 0)';
        cont.style.opacity = '1';
        return awaitDockTransition(cont, 440, function () {
            clearSwipeInlineStyles(cont);
        });
    }

    /**
     * @param {HTMLElement} cont
     * @param {() => void} updateSafeAreaBlur
     * @returns {() => void}
     */
    function dismissDockSmoothly(cont, updateSafeAreaBlur) {
        function finalize() {
            clearSwipeInlineStyles(cont);
            cont.classList.remove('is-expanded');
            updateSafeAreaBlur();
        }
        if (prefersReducedMotion()) {
            finalize();
            return function () {};
        }
        cont.style.transition = SWIPE_DISMISS_TRANSITION;
        cont.style.transform = 'translate3d(0, -100%, 0)';
        cont.style.opacity = '0';
        return awaitDockTransition(cont, 260, finalize);
    }

    /**
     * @param {Element | null} navEl
     * @param {EventTarget | null} target
     * @returns {boolean}
     */
    function canTriggerSwipeCloseFromTarget(navEl, target) {
        const isNodeTarget = Boolean(
            target && typeof (/** @type {{ nodeType?: unknown }} */ (target).nodeType) === 'number'
        );
        if (!navEl || !isNodeTarget || !navEl.contains(/** @type {Node} */ (target))) {
            return true;
        }
        const hasOverflow = navEl.scrollHeight > navEl.clientHeight + 1;
        if (!hasOverflow) {
            return true;
        }
        return navEl.scrollTop + navEl.clientHeight >= navEl.scrollHeight - 1;
    }

    /**
     * @param {HTMLElement} cont
     * @param {() => void} updateSafeAreaBlur
     */
    function setupSwipeToClose(cont, updateSafeAreaBlur) {
        let touchStartY = 0;
        let touchStartX = 0;
        let touchStartTime = 0;
        let canSwipeClose = false;
        let isPulling = false;
        let rafPending = false;
        let pendingOffset = 0;
        /** @type {(() => void) | null} */
        let cancelPendingTransition = null;

        function flushPullFrame() {
            rafPending = false;
            if (!isPulling) {
                return;
            }
            const progress = Math.min(1, pendingOffset / SWIPE_MAX_PULL_PX);
            cont.style.transition = 'none';
            cont.style.willChange = 'transform, opacity';
            cont.style.transform = `translate3d(0, -${pendingOffset.toFixed(1)}px, 0)`;
            cont.style.opacity = String((1 - progress * 0.18).toFixed(3));
        }

        /** @param {number} offset */
        function schedulePullFrame(offset) {
            pendingOffset = offset;
            if (
                typeof window !== 'undefined' &&
                typeof window.requestAnimationFrame === 'function'
            ) {
                if (!rafPending) {
                    rafPending = true;
                    window.requestAnimationFrame(flushPullFrame);
                }
            } else {
                flushPullFrame();
            }
        }

        cont.addEventListener(
            'touchstart',
            function (event) {
                if (cancelPendingTransition) {
                    cancelPendingTransition();
                    cancelPendingTransition = null;
                }
                if (
                    !isMobile() ||
                    !cont.classList.contains('is-expanded') ||
                    !event.touches ||
                    event.touches.length !== 1
                ) {
                    canSwipeClose = false;
                    isPulling = false;
                    return;
                }
                const touch = event.touches[0];
                touchStartY = touch.clientY;
                touchStartX = touch.clientX;
                touchStartTime = Date.now();
                isPulling = false;
                canSwipeClose = canTriggerSwipeCloseFromTarget(
                    cont.querySelector('nav'),
                    event.target
                );
            },
            { passive: true }
        );

        cont.addEventListener(
            'touchmove',
            function (event) {
                if (!canSwipeClose || !isMobile() || !cont.classList.contains('is-expanded')) {
                    return;
                }
                const touch = event.touches && event.touches[0];
                if (!touch) {
                    return;
                }
                const deltaY = touchStartY - touch.clientY;
                const deltaX = Math.abs(touchStartX - touch.clientX);
                if (deltaY > 4 && deltaY > deltaX) {
                    isPulling = true;
                    schedulePullFrame(computeRubberBandOffset(deltaY));
                } else if (isPulling) {
                    schedulePullFrame(0);
                }
            },
            { passive: true }
        );

        cont.addEventListener(
            'touchend',
            function (event) {
                if (!canSwipeClose || !isMobile() || !cont.classList.contains('is-expanded')) {
                    canSwipeClose = false;
                    isPulling = false;
                    return;
                }
                const touch = event.changedTouches && event.changedTouches[0];
                const wasPulling = isPulling;
                canSwipeClose = false;
                isPulling = false;
                rafPending = false;
                if (!touch) {
                    if (wasPulling) {
                        cancelPendingTransition = springBackDock(cont);
                    }
                    return;
                }
                const deltaY = touchStartY - touch.clientY;
                const deltaX = Math.abs(touchStartX - touch.clientX);
                const elapsed = Math.max(1, Date.now() - touchStartTime);
                const velocity = deltaY / elapsed;
                const shouldClose =
                    deltaY > deltaX &&
                    (deltaY >= SWIPE_CLOSE_THRESHOLD_PX ||
                        (deltaY >= 20 && velocity >= SWIPE_VELOCITY_THRESHOLD));

                if (shouldClose) {
                    cancelPendingTransition = dismissDockSmoothly(cont, updateSafeAreaBlur);
                } else if (wasPulling) {
                    cancelPendingTransition = springBackDock(cont);
                }
            },
            { passive: true }
        );

        cont.addEventListener(
            'touchcancel',
            function () {
                const wasPulling = isPulling;
                canSwipeClose = false;
                isPulling = false;
                rafPending = false;
                if (wasPulling) {
                    cancelPendingTransition = springBackDock(cont);
                }
            },
            { passive: true }
        );
    }

    function initMobileDock() {
        const cont = document.getElementById('cont');
        const titleLink =
            document.querySelector('#cont .brand-title a, #cont h1 a') ||
            document.querySelector('#cont .brand-title, #cont h1');

        if (!cont || !titleLink || titleLink.hasAttribute('data-mobile-dock-initialized')) {
            return;
        }

        titleLink.setAttribute('data-mobile-dock-initialized', 'true');

        const safeAreaBlur = isMobile() ? getSafeAreaBlur() : null;
        const contEl = cont;

        function updateSafeAreaBlur() {
            if (!safeAreaBlur) {
                return;
            }
            if (contEl.classList.contains('is-expanded')) {
                safeAreaBlur.classList.add('is-visible');
            } else {
                safeAreaBlur.classList.remove('is-visible');
            }
        }

        titleLink.addEventListener('click', function (event) {
            // On desktop: standard navigation to href
            if (!isMobile()) {
                return;
            }

            // On mobile:
            if (!cont.classList.contains('is-expanded')) {
                // 1. Collapsed state: single click expands dock
                event.preventDefault();
                event.stopPropagation();
                cont.classList.add('is-expanded');
                updateSafeAreaBlur();
                forceSafariToolbarResample();
            } else {
                // 2. Expanded state:
                cont.classList.remove('is-expanded');
                updateSafeAreaBlur();

                const href = titleLink.getAttribute('href');
                if (href) {
                    const customNavEvent = new CustomEvent('mobile-dock:navigate', {
                        detail: { url: href },
                        bubbles: true,
                    });
                    window.dispatchEvent(customNavEvent);

                    if (
                        typeof window.location !== 'undefined' &&
                        event.isTrusted &&
                        typeof window.location.assign === 'function'
                    ) {
                        window.location.assign(href);
                    }
                }
            }
        });

        setupSwipeToClose(cont, updateSafeAreaBlur);

        // Close dropdown when tapping outside or on non-interactive sheet space
        document.addEventListener('click', function (event) {
            if (!cont.classList.contains('is-expanded')) {
                return;
            }
            const target = event.target;
            const isNode = Boolean(
                target &&
                typeof (/** @type {{ nodeType?: unknown }} */ (target).nodeType) === 'number'
            );
            const clickedInside = isNode && cont.contains(/** @type {Node} */ (target));
            const clickedInteractive =
                clickedInside &&
                target instanceof Element &&
                Boolean(target.closest('a, button, [role="button"]'));

            if (!clickedInside || (isMobile() && !clickedInteractive)) {
                cont.classList.remove('is-expanded');
                updateSafeAreaBlur();
            }
        });

        // Handle scroll-down dimming and scroll-up/bottom recovery on mobile
        let lastScrollY = typeof window !== 'undefined' ? window.scrollY || 0 : 0;
        let cachedWindowHeight = 0;
        let cachedDocHeight = 0;

        function updateDimensions() {
            if (typeof window !== 'undefined') {
                cachedWindowHeight = window.innerHeight || 0;
                const scrollEl = document.documentElement || document.body;
                cachedDocHeight = scrollEl ? scrollEl.scrollHeight : 0;
            }
        }

        if (typeof window !== 'undefined') {
            window.addEventListener('resize', updateDimensions, { passive: true });
            window.addEventListener('load', updateDimensions);

            // Watch for changes in document height due to lazy-loaded images or DOM modifications
            if (typeof window.ResizeObserver === 'function') {
                const observer = new window.ResizeObserver(updateDimensions);
                observer.observe(document.body);
            }

            updateDimensions();
        }

        /**
         * Bolt Optimization:
         * - What: Gate scroll work behind a `ticking` flag and `requestAnimationFrame`.
         * - Why: The previous implementation fired synchronous DOM evaluations and class mutations directly within the high-frequency `scroll` event. This forces execution outside the browser's paint cycle, causing layout thrashing.
         * - Impact: Measurably reduces main thread overhead by decoupling the high-frequency event capture from DOM writes, ensuring class mutations happen safely inside the rAF loop.
         */
        let ticking = false;
        function handleScroll() {
            if (!ticking) {
                if (
                    typeof window !== 'undefined' &&
                    typeof window.requestAnimationFrame === 'function'
                ) {
                    window.requestAnimationFrame(() => {
                        processScroll();
                        ticking = false;
                    });
                    ticking = true;
                } else {
                    processScroll();
                }
            }
        }

        /**
         * @param {boolean} add
         */
        function toggleScrolledDownClass(add) {
            if (cont) {
                if (add) {
                    cont.classList.add('is-scrolled-down');
                } else {
                    cont.classList.remove('is-scrolled-down');
                }
            }
            if (document.body) {
                if (add) {
                    document.body.classList.add('is-scrolled-down');
                } else {
                    document.body.classList.remove('is-scrolled-down');
                }
            }
        }

        function processScroll() {
            if (!isMobile()) {
                toggleScrolledDownClass(false);
                return;
            }

            const currentScrollY = window.scrollY || 0;
            const isNearTop = currentScrollY <= 60;
            const isNearBottom =
                cachedDocHeight > 0 && currentScrollY + cachedWindowHeight >= cachedDocHeight - 60;
            const isScrollingDown = currentScrollY > lastScrollY && currentScrollY > 60;

            if (isNearTop || isNearBottom || currentScrollY < lastScrollY) {
                // Scrolling up, at top, or reached bottom -> restore 100% opacity
                toggleScrolledDownClass(false);
            } else if (isScrollingDown) {
                // Scrolling down past threshold -> dim title & social icons to 10%
                toggleScrolledDownClass(true);
            }

            lastScrollY = currentScrollY;
        }

        window.addEventListener('scroll', handleScroll, { passive: true });
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initMobileDock);
        } else {
            initMobileDock();
        }
    }

    const testing = {
        initMobileDock,
        _resetCache: () => {
            mobileMediaQuery = null;
        },
    };
    if (typeof window !== 'undefined') {
        window.__MobileDockForTesting = testing;
    }

    /* eslint-disable no-undef */
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = testing;
    }
    /* eslint-enable no-undef */
})();
