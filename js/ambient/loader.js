/* Ambient assets loader using CDNLoader (no modules) */
(function () {
    /** @type {MediaQueryList | null} */
    let prefersReducedMotionMediaQuery = null;

    /**
     * @param {{shouldSkipLoader: () => boolean, loadLegacyAmbient: () => Promise<void>}} api
     */
    function exportTesting(api) {
        if (typeof window !== 'undefined') {
            window.__AmbientLoaderForTesting = api;
        }
        /* eslint-disable no-undef */
        if (typeof module !== 'undefined' && module.exports) {
            module.exports = api;
        }
        /* eslint-enable no-undef */
    }

    function shouldSkipLoader() {
        if (prefersReducedMotionMediaQuery === null && window.matchMedia) {
            prefersReducedMotionMediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        }

        const prefersReduced = prefersReducedMotionMediaQuery
            ? prefersReducedMotionMediaQuery.matches
            : false;
        return prefersReduced || window.innerWidth < 1024 || !window.CDNLoader;
    }

    async function loadLegacyAmbient() {
        const loader = window.CDNLoader;
        if (!loader) {
            return;
        }
        // Dynamic scripts with async=false download together and run in document order.
        const files = [
            '/js/vendor/sketch.js',
            '/js/ambient/config/default.js',
            '/js/ambient/ambient.js',
        ];
        await Promise.all(files.map((src) => loader.loadScriptSequential([src], { async: false })));
    }

    /**
     * @param {unknown} e
     */
    function handleAsyncError(e) {
        if (
            typeof window !== 'undefined' &&
            window !== null &&
            window.console &&
            typeof window.console.warn === 'function'
        ) {
            window.console.warn('Ambient async loader failed:', e);
        }
    }

    /* istanbul ignore else */
    function getFallbackLogger() {
        if (window !== null && window.console && typeof window.console.warn === 'function') {
            return window.console.warn.bind(window.console);
        }
        /* istanbul ignore next */
        return null;
    }

    /**
     * @param {unknown} e
     */
    function handleSyncError(e) {
        /* istanbul ignore if */
        if (typeof window === 'undefined') {
            return;
        }
        if (window.AppLogger && typeof window.AppLogger.error === 'function') {
            window.AppLogger.error('Ambient initialization failed:', e);
            return;
        }
        const logger = getFallbackLogger();
        if (logger) {
            logger('Ambient initialization failed:', e);
        }
    }

    function init() {
        if (shouldSkipLoader()) {
            exportTesting({
                shouldSkipLoader,
                loadLegacyAmbient,
            });
            return;
        }

        const loader = window.CDNLoader;
        if (document.body?.getAttribute('data-page-type') === 'home' && loader) {
            Promise.all([
                loader.loadCssWithFallback(['/css/ambient/ambient.css']),
                loader.loadScriptSequential(['/js/ambient/quantum_particles.js'], { defer: true }),
                loadLegacyAmbient(),
            ]).catch(handleAsyncError);
        }

        exportTesting({ shouldSkipLoader, loadLegacyAmbient });
    }

    function start() {
        try {
            init();
        } catch (e) {
            if (
                typeof window !== 'undefined' &&
                window.console &&
                typeof window.console.error === 'function'
            ) {
                window.console.error('Ambient sync error:', e);
            }
            handleSyncError(e);
        }
    }

    // Let the background photograph finish before starting the canvas and WebGL layers.
    if (typeof document !== 'undefined' && document.readyState !== 'complete') {
        window.addEventListener('load', start, { once: true });
    } else {
        start();
    }
})();
