'use strict';

(function () {
    const KEY_FORWARD = new Set(['ArrowRight', 'ArrowDown']);
    const KEY_BACKWARD = new Set(['ArrowLeft', 'ArrowUp']);

    /**
     * Bolt Optimization:
     * - What: Extract the large CSS selector array and `.join(', ')` call into a constant.
     * - Why: The original `shouldUseElement` function re-created this array and concatenated it on every call, which happens for every DOM node during `collectBlocks` traversal.
     * - Impact: Eliminates unnecessary garbage collection pressure and main-thread blocking time by evaluating the string concatenation exactly once at startup instead of N times.
     */
    const BLOCK_ELEMENT_SELECTOR = [
        '.post-heading',
        '.post-content h1',
        '.post-content h2',
        '.post-content h3',
        '.post-content h4',
        '.post-content h5',
        '.post-content h6',
        '.post-content p',
        '.post-content img',
        '.post-content figure',
        '.post-content blockquote',
        '.post-content li',
        '.post-content pre',
        '.post-content table',
        '.post-content video',
        '.post-content .visual-block',
    ].join(', ');
    /** @type {Element[]} */
    let blocks = [];

    /**
     * @param {string} msg
     * @param {unknown} e
     */
    function logWarning(msg, e) {
        if (
            typeof window !== 'undefined' &&
            window !== null &&
            window.console &&
            typeof window.console.warn === 'function'
        ) {
            window.console.warn(msg, e);
        }
    }

    /** @type {number[]} */
    let blockPositions = []; // Used for fallback
    /** @type {Element | null} */
    let topSentinel = null;
    let currentIndex = -1;
    /** @type {number | null} */
    let pendingIndex = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let pendingTimeout = null;
    /** @type {IntersectionObserver | null} */
    let observer = null;
    let useObserver = false;
    /** @type {Set<Element>} */
    const visibleBlocks = new Set(); // To track blocks active at the probe line

    /**
     * Ensure we run init when DOM is ready.
     * @param {() => void} fn
     */
    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    /**
     * Bolt Optimization:
     * - What: Cache `MediaQueryList` object from `window.matchMedia`.
     * - Why: Calling `window.matchMedia` repeatedly incurs unnecessary main-thread parsing and garbage collection overhead. The cached object's `.matches` property is reactive.
     * - Impact: Eliminates main-thread re-evaluation for subsequent checks.
     */

    /**
     * Bolt Optimization:
     * - What: Cache `window.innerHeight` and document height during `resize` and `load` events.
     * - Why: `isAtTopOrBottom`, `getIndexFromFallback`, `clampScrollTop`, and `scrollFallback` are called frequently (especially via `scroll` handlers or debounced resize). Reading layout properties (`window.innerHeight`, `document.body.scrollHeight`) synchronously repeatedly forces the browser to evaluate layout, causing main-thread overhead.
     * - Impact: Eliminates redundant synchronous layout recalculations during scrolling and navigation events by relying on cached dimensions.
     */
    let cachedInnerHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
    let cachedDocHeight = 0;

    function getDocHeight() {
        return Math.max(
            document.body ? document.body.scrollHeight : 0,
            document.documentElement ? document.documentElement.scrollHeight : 0
        );
    }

    function updateCachedDimensions() {
        if (typeof window !== 'undefined') {
            cachedInnerHeight = window.innerHeight;
            cachedDocHeight = getDocHeight();
        }
    }

    /** @type {MediaQueryList | null} */
    let prefersReducedMotionMediaQuery = null;

    function prefersReducedMotion() {
        try {
            if (prefersReducedMotionMediaQuery === null && window.matchMedia) {
                prefersReducedMotionMediaQuery = window.matchMedia(
                    '(prefers-reduced-motion: reduce)'
                );
            }
            return prefersReducedMotionMediaQuery ? prefersReducedMotionMediaQuery.matches : false;
        } catch (e) {
            logWarning('[block-navigation] prefersReducedMotion error:', e);
            return false;
        }
    }

    function isEditableActive() {
        const active = /** @type {HTMLElement | null} */ (document.activeElement);
        if (!active) {
            return false;
        }

        const tagName = active.tagName;
        return (
            active.isContentEditable ||
            tagName === 'INPUT' ||
            tagName === 'TEXTAREA' ||
            tagName === 'SELECT'
        );
    }

    /**
     * @param {Element} element
     * @returns {boolean}
     */
    function isIgnoredElement(element) {
        return (
            element.matches('script, style, noscript') ||
            element.closest('[data-block-nav="ignore"]') !== null
        );
    }

    /**
     * @param {Element} element
     * @param {Element | null} lastElement
     * @returns {boolean}
     */
    function shouldGroupWithLast(element, lastElement) {
        return (
            isParagraphElement(element) &&
            lastElement !== null &&
            isParagraphElement(lastElement) &&
            lastElement.parentElement === element.parentElement
        );
    }

    /**
     * @param {Element} element
     * @returns {boolean}
     */
    function isExplicitBlock(element) {
        return element.matches('[data-block-nav="block"]');
    }

    /**
     * @param {Element | null} element
     * @returns {boolean}
     */
    function shouldUseElement(element) {
        if (!element || isIgnoredElement(element)) {
            return false;
        }

        if (isExplicitBlock(element)) {
            return true;
        }

        if (element.closest('[data-block-nav="block"]')) {
            return false;
        }

        // Elements nested inside another matched block (e.g. <p> inside
        // <blockquote>, <img> inside <figure>) belong to that block and are
        // not separate navigation targets.
        if (element.parentElement && element.parentElement.closest(BLOCK_ELEMENT_SELECTOR)) {
            return false;
        }

        return checkElementMatches(element);
    }

    /**
     * @param {Element} element
     * @returns {boolean}
     */
    function checkElementMatches(element) {
        if (element.matches('.intro-header')) {
            return true;
        } else if (element.matches('.post-heading')) {
            return !element.closest('.intro-header');
        } else if (element.matches(BLOCK_ELEMENT_SELECTOR)) {
            return true;
        }

        return false;
    }

    /**
     * @param {Element | null} element
     * @returns {boolean}
     */
    function isParagraphElement(element) {
        return (
            element !== null &&
            typeof element.matches === 'function' &&
            element.matches('.post-content p')
        );
    }

    /**
     * Bolt Optimization:
     * - What: Replaced O(N) DOM-wide `TreeWalker` traversal with a single natively-optimized `querySelectorAll` call.
     * - Why: `TreeWalker` visits every single element in `document.body` (including thousands of wrappers, spans, and non-target nodes on image-heavy pages), invoking expensive `.matches()` and `.closest()` checks in JS-land for each.
     * - Impact: Measurably reduces main-thread JS execution time during page load and resize events by delegating the initial filtering to the browser's highly-optimized C++ selector engine.
     */
    function collectBlocks() {
        // Collect candidates natively instead of visiting every DOM node via TreeWalker
        const candidates = document.querySelectorAll(
            '[data-block-nav="block"], .intro-header, ' + BLOCK_ELEMENT_SELECTOR
        );
        /** @type {Element[]} */
        const ordered = [];
        const seen = new Set();

        /** @param {Element} element */
        const addIfValid = (element) => {
            if (!shouldUseElement(element) || seen.has(element)) {
                return;
            }
            const lastElement = ordered.length ? ordered[ordered.length - 1] : null;
            if (!shouldGroupWithLast(element, lastElement)) {
                ordered.push(element);
            }
            seen.add(element);
        };
        for (let i = 0; i < candidates.length; i++) {
            addIfValid(candidates[i]);
        }

        return ordered;
    }

    // Fallback: the original updatePositions implementation for older browsers
    function updatePositions() {
        if (!blocks.length) {
            blockPositions = [];
            syncCurrentIndex();
            return;
        }

        const scrollY = window.scrollY;
        /**
         * Bolt Optimization:
         * - What: Replace Array.prototype.map with a traditional for loop.
         * - Why: updatePositions can be called frequently on load/resize. Using .map allocates a new callback function closure and a new array on every invocation, causing memory churn and GC overhead.
         * - Impact: Eliminates function and intermediate array allocation overhead in a hot path, reducing GC pressure.
         */
        blockPositions = new Array(blocks.length);
        for (let i = 0; i < blocks.length; i++) {
            const element = blocks[i];
            if (topSentinel && element === topSentinel) {
                blockPositions[i] = 0;
            } else {
                blockPositions[i] = element.getBoundingClientRect().top + scrollY;
            }
        }
        syncCurrentIndex();
    }

    function setupIntersectionObserver() {
        if (typeof window.IntersectionObserver === 'undefined') {
            useObserver = false;
            return;
        }

        useObserver = true;

        if (observer) {
            observer.disconnect();
        }
        visibleBlocks.clear();

        // We want to detect which block spans across the 25% probe line.
        // The original logic checks: probe >= blockPositions[i]
        // Which means we find the last block whose top edge is ABOVE the probe line.
        // We can create a 0-height intersection root margin exactly at 25% of the viewport.
        // If an element intersects this line, it is the active block.
        // Since we want the rootMargin to be exactly at 25% from top:
        // top margin = -25%, bottom margin = -75% (viewport height - 25%).
        const options = {
            root: null,
            rootMargin: '-25% 0px -75% 0px',
            threshold: 0,
        };

        observer = new window.IntersectionObserver((entries) => {
            let changed = false;
            /**
             * Bolt Optimization:
             * - What: Replace Array.prototype.forEach with a traditional for loop.
             * - Why: The intersection observer callback can fire frequently during scrolling. Using .forEach allocates a new callback function closure on every invocation, causing memory churn and GC overhead.
             * - Impact: Eliminates redundant function allocations during scroll events, slightly reducing main thread GC pressure.
             */
            for (let i = 0; i < entries.length; i++) {
                const entry = entries[i];
                const target = entry.target;
                if (entry.isIntersecting) {
                    visibleBlocks.add(target);
                    changed = true;
                } else {
                    visibleBlocks.delete(target);
                    changed = true;
                }
            }

            if (changed) {
                syncCurrentIndex();
            }
        }, options);

        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i];
            if (block !== topSentinel) {
                observer.observe(block);
            }
        }
    }

    let hasCollectedBlocks = false;

    /**
     * Bolt Optimization:
     * - What: Cache the result of `collectBlocks()` to prevent redundant DOM queries.
     * - Why: The original `refreshBlocks()` called `collectBlocks()` (and thus `document.querySelectorAll`) every time an image loaded or the window resized. Since the DOM structure of blocks doesn't change after the initial page load, this caused unnecessary CPU overhead and memory allocation.
     * - Impact: Measurably reduces main-thread blocking time during image loading sequences and window resizes by eliminating redundant DOM queries.
     */
    function refreshBlocks() {
        if (!hasCollectedBlocks) {
            const contentBlocks = collectBlocks();
            topSentinel = document.body || document.documentElement || null;
            blocks = topSentinel ? [topSentinel].concat(contentBlocks) : contentBlocks;
            hasCollectedBlocks = true;
        }

        setupIntersectionObserver();

        if (!useObserver) {
            updatePositions();
        } else {
            syncCurrentIndex();
        }
    }

    function syncCurrentIndex() {
        if (pendingIndex !== null) {
            return;
        }
        currentIndex = getCurrentIndex();
    }

    function isAtTopOrBottom() {
        if (topSentinel && window.scrollY <= 1) {
            return 0;
        }

        const atBottom =
            cachedDocHeight > 0 && window.scrollY + cachedInnerHeight >= cachedDocHeight - 1;
        if (atBottom) {
            return blocks.length - 1;
        }

        return null;
    }

    function getIndexFromObserver() {
        if (visibleBlocks.size === 0) {
            return currentIndex !== -1 ? currentIndex : 0;
        }

        let bestIndex = 0;
        /**
         * Bolt Optimization:
         * - What: Replace Set.prototype.forEach with a for...of loop.
         * - Why: getIndexFromObserver is called frequently on scroll. Using .forEach allocates a new callback function on every call, increasing memory churn.
         * - Impact: Eliminates function allocation overhead in a hot path, reducing GC pressure.
         */
        for (const element of visibleBlocks) {
            const index = blocks.indexOf(element);
            if (index > bestIndex) {
                bestIndex = index;
            }
        }
        return bestIndex;
    }

    function getIndexFromFallback() {
        if (!blockPositions.length) {
            return -1;
        }
        const probe = window.scrollY + cachedInnerHeight * 0.25;
        let bestIndex = 0;
        for (let i = 0; i < blockPositions.length; i += 1) {
            if (probe >= blockPositions[i]) {
                bestIndex = i;
            } else {
                break;
            }
        }
        return bestIndex;
    }

    function getCurrentIndex() {
        if (!blocks.length) {
            return -1;
        }

        const edgeIndex = isAtTopOrBottom();
        if (edgeIndex !== null) {
            return edgeIndex;
        }

        if (useObserver) {
            return getIndexFromObserver();
        }

        return getIndexFromFallback();
    }

    /** @param {number} value */
    function clampScrollTop(value) {
        const maxScroll = cachedDocHeight - cachedInnerHeight;
        if (!Number.isFinite(maxScroll) || maxScroll < 0) {
            return Math.max(0, value);
        }
        return Math.max(0, Math.min(value, maxScroll));
    }

    /**
     * @param {number} index
     * @param {'auto' | 'smooth'} behavior
     */
    function startPending(index, behavior) {
        const delay = behavior === 'auto' ? 150 : 600;
        pendingIndex = index;
        if (pendingTimeout !== null) {
            clearTimeout(pendingTimeout);
        }
        pendingTimeout = setTimeout(() => {
            currentIndex = /** @type {number} */ (pendingIndex);
            pendingIndex = null;
        }, delay);
    }

    /**
     * @param {HTMLElement} target
     * @param {boolean} isFirstContentBlock
     * @returns {boolean}
     */
    function shouldAlignStart(target, isFirstContentBlock) {
        if (isFirstContentBlock) {
            return true;
        }
        if (typeof target.getAttribute === 'function') {
            const align = target.getAttribute('data-block-nav-align');
            if (align === 'start') {
                return true;
            }
            if (align === 'center') {
                return false;
            }
        }
        return typeof target.tagName === 'string' && target.tagName.toUpperCase() === 'SECTION';
    }

    /**
     * @param {HTMLElement} target
     * @param {ScrollBehavior} behavior
     * @param {boolean} isFirstContentBlock
     */
    function scrollFallback(target, behavior, isFirstContentBlock) {
        const rect = target.getBoundingClientRect();
        const elementHeight = rect.height || target.offsetHeight || 0;
        const alignStart = shouldAlignStart(target, isFirstContentBlock);
        let scrollMarginTop = 0;
        if (
            alignStart &&
            !isFirstContentBlock &&
            typeof window !== 'undefined' &&
            typeof window.getComputedStyle === 'function' &&
            typeof Element !== 'undefined' &&
            target instanceof Element
        ) {
            const parsedMargin = Number.parseFloat(window.getComputedStyle(target).scrollMarginTop);
            if (Number.isFinite(parsedMargin) && parsedMargin > 0) {
                scrollMarginTop = parsedMargin;
            }
        }
        const offset = alignStart
            ? scrollMarginTop
            : Math.max(0, (cachedInnerHeight - Math.max(elementHeight, 1)) / 2);
        const top = clampScrollTop(rect.top + window.scrollY - offset);
        window.scrollTo({
            top,
            behavior,
        });
    }

    /**
     * @param {HTMLElement} target
     * @param {boolean} isTopSentinel
     * @param {ScrollBehavior} behavior
     * @param {boolean} isFirstContentBlock
     */
    function performScroll(target, isTopSentinel, behavior, isFirstContentBlock) {
        if (isTopSentinel) {
            window.scrollTo({ top: 0, behavior });
        } else {
            const blockAlignment = shouldAlignStart(target, isFirstContentBlock)
                ? 'start'
                : 'center';
            try {
                target.scrollIntoView({
                    behavior,
                    block: blockAlignment,
                    inline: 'nearest',
                });
            } catch (error) {
                if (typeof window !== 'undefined' && window.console) {
                    window.console.warn(
                        '[block-navigation] scrollIntoView failed, using fallback:',
                        error
                    );
                }
                scrollFallback(target, behavior, isFirstContentBlock);
            }
        }
    }

    /** @param {number} index */
    function scrollToIndex(index) {
        if (index < 0 || index >= blocks.length) {
            return;
        }

        const target = /** @type {HTMLElement} */ (blocks[index]);
        const isTopSentinel = topSentinel !== null && target === topSentinel;
        const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
        const isFirstContentBlock = index <= (topSentinel ? 1 : 0);

        performScroll(target, isTopSentinel, behavior, isFirstContentBlock);
        startPending(index, behavior);
    }

    /** @param {KeyboardEvent} event */
    function handleEscapeKey(event) {
        const backButton = /** @type {HTMLElement | null} */ (document.querySelector('.nav-back'));
        if (backButton) {
            event.preventDefault();
            backButton.click();
        }
    }

    /** @param {string} key */
    function calculateNextIndex(key) {
        const delta = KEY_FORWARD.has(key) ? 1 : -1;
        let startIndex = currentIndex === -1 ? getCurrentIndex() : currentIndex;
        if (startIndex === -1) {
            startIndex = 0;
        }
        return Math.min(Math.max(startIndex + delta, 0), blocks.length - 1);
    }

    /**
     * @param {string} key
     * @returns {boolean}
     */
    function isNavigationKey(key) {
        return KEY_FORWARD.has(key) || KEY_BACKWARD.has(key);
    }

    function getStartIndex() {
        const startIndex = currentIndex === -1 ? getCurrentIndex() : currentIndex;
        return startIndex === -1 ? 0 : startIndex;
    }

    /** @param {KeyboardEvent} event */
    function handleKeydown(event) {
        if (isEditableActive()) {
            return;
        }

        if (event.key === 'Escape') {
            handleEscapeKey(event);
            return;
        }

        if (!isNavigationKey(event.key) || !blocks.length) {
            return;
        }

        event.preventDefault();
        const nextIndex = calculateNextIndex(event.key);
        const startIndex = getStartIndex();

        if (nextIndex !== startIndex) {
            currentIndex = nextIndex;
            scrollToIndex(nextIndex);
        }
    }

    /**
     * Optimized debounce that aligns execution with the browser's render cycle using requestAnimationFrame.
     *
     * Bolt Optimization:
     * - What: Wrap the final delayed execution in `requestAnimationFrame`.
     * - Why: The original `debounce` used only `setTimeout`, causing synchronous DOM geometry reads (e.g. `getBoundingClientRect` inside `updatePositions`) to execute out-of-sync with the paint cycle, leading to layout thrashing and scroll jitter on heavy image pages.
     * - Impact: Measurably reduces main-thread blocking time during scroll/resize events by guaranteeing layout recalculations happen immediately before the frame is drawn. Prevents forced synchronous layouts.
     */
    /**
     * @param {(...args: any[]) => void} fn
     * @param {number} delay
     * @returns {(...args: any[]) => void}
     */
    function debounce(fn, delay) {
        /** @type {ReturnType<typeof setTimeout> | undefined} */
        let timeout;
        /** @type {number | undefined} */
        let rafId;
        return (
            /**
             * @this {unknown}
             * @param {...any} args
             */
            function debounced(...args) {
                if (timeout !== undefined) {
                    clearTimeout(timeout);
                }
                if (rafId && typeof window !== 'undefined' && window.cancelAnimationFrame) {
                    window.cancelAnimationFrame(rafId);
                }
                timeout = setTimeout(() => {
                    if (typeof window !== 'undefined' && window.requestAnimationFrame) {
                        rafId = window.requestAnimationFrame(() => fn.apply(this, args));
                    } else {
                        fn.apply(this, args);
                    }
                }, delay);
            }
        );
    }

    /**
     * Bolt Optimization:
     * - What: Replace O(N) individual image `load` event listeners with a single O(1) document-level capturing listener.
     * - Why: The previous implementation iterated over all `document.images` and attached individual event listeners to each incomplete image. On image-heavy pages, this consumes extra memory and increases initialization time.
     * - Impact: Measurably reduces memory allocation for event listeners and eliminates O(N) main-thread execution time during initialization by leveraging event delegation (capturing phase for `load` events).
     */
    function bindImageLoadHandlers() {
        const debouncedSync = debounce(() => {
            updateCachedDimensions();
            syncCurrentIndex();
        }, 150);
        const debouncedUpdate = debounce(() => {
            updateCachedDimensions();
            updatePositions();
        }, 150);

        document.addEventListener(
            'load',
            (event) => {
                const target = /** @type {Element | null} */ (event.target);
                if (target && target.tagName === 'IMG') {
                    if (!useObserver) {
                        debouncedUpdate();
                    } else {
                        debouncedSync();
                    }
                }
            },
            true
        );
    }

    function init() {
        updateCachedDimensions();
        refreshBlocks();
        bindImageLoadHandlers();

        const handleResizeUpdate = debounce(() => {
            updateCachedDimensions();
            updatePositions();
        }, 150);

        const handleResizeSync = debounce(() => {
            updateCachedDimensions();
            syncCurrentIndex();
        }, 150);

        if (!useObserver) {
            window.addEventListener('resize', handleResizeUpdate, { passive: true });
            window.addEventListener('load', () => {
                updateCachedDimensions();
                updatePositions();
            });
        } else {
            window.addEventListener('resize', handleResizeSync, { passive: true });
            window.addEventListener('load', () => {
                updateCachedDimensions();
                syncCurrentIndex();
            });
        }
        document.addEventListener('keydown', handleKeydown, { passive: false });

        let tickingScroll = false;
        window.addEventListener(
            'scroll',
            () => {
                if (!tickingScroll) {
                    if (typeof window !== 'undefined' && window.requestAnimationFrame) {
                        window.requestAnimationFrame(() => {
                            syncCurrentIndex();
                            tickingScroll = false;
                        });
                    } else {
                        syncCurrentIndex();
                        tickingScroll = false;
                    }
                    tickingScroll = true;
                }
            },
            { passive: true }
        );
    }

    ready(init);

    const testing = {
        clampScrollTop,
        isEditableActive,
        shouldUseElement,
        checkElementMatches,
        shouldGroupWithLast,
        getStartIndex,
        handleEscapeKey,
        debounce,
        getIndexFromFallback,
        calculateNextIndex,
        scrollToIndex,
        performScroll,
        resetCache: () => {
            hasCollectedBlocks = false;
        },
    };

    if (typeof window !== 'undefined') {
        window.__BlockNavigationForTesting = testing;
    }

    /* eslint-disable no-undef */
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = testing;
    }
    /* eslint-enable no-undef */
})();
