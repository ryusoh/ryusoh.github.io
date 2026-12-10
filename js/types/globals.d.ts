// Type-only ambient declarations for environment globals used by first-party
// scripts. Never shipped — consumed by `tsc --checkJs` only. See
// docs/js-typing-strategy.md.

interface Gsap {
    quickTo: Function;
    quickSetter: Function;
    set: Function;
    to: Function;
    timeline: (vars?: object) => { to: Function };
    registerPlugin?: Function;
}

declare const gsap: Gsap;
declare const SplitText: any;
declare const ThumbHash: unknown;
declare const Sketch: any;

interface NetworkInformation {
    saveData?: boolean;
    effectiveType?: string;
}

interface Navigator {
    connection?: NetworkInformation;
    mozConnection?: NetworkInformation;
    webkitConnection?: NetworkInformation;
}

declare class Lenis {
    constructor(options?: Record<string, unknown>);
}

interface Window {
    Lenis?: typeof Lenis;
    lenis?: Lenis;
    LenisInit?: {
        initLenis: (options?: Record<string, unknown>) => Lenis | null;
        isReducedMotion: () => boolean;
    };
    __MobileDockForTesting?: { initMobileDock: () => void };
    SplitText?: any;
    __FontAwesomeLoaderForTesting?: { FontAwesomeLoader: new () => any };
    /** GSAP animation library */
    gsap?: Gsap;
    /** Cursor instances for cleanup */
    cursorInstances?: { cursor: unknown };
    /** Configuration for Ambient */
    AMBIENT_CONFIG?: {
        enabled: boolean;
        minWidth: number;
        maxParticles: number;
        densityDivisor: number;
        radius: { min: number; max: number };
        alpha: { min: number; max: number };
        speed: number;
        zIndex: number;
        blend: string;
        respectReducedMotion: boolean;
    };
    /** Default config initializer exposed for testing */
    __DefaultConfigForTesting?: {
        init: () => void;
    };

    __AmbientLoaderForTesting?: {
        shouldSkipLoader: () => boolean;
        loadLegacyAmbient: () => Promise<void>;
    };
    AppLogger?: {
        error: (msg: string, e?: unknown) => void;
        warn: (msg: string, e?: unknown) => void;
        info: (msg: string, e?: unknown) => void;
    };
    __ImageFallbackForTesting?: {
        parseFallbacks: (el: HTMLElement) => string[] | null;
        initFallback: (
            el: HTMLImageElement & {
                __fallbackList?: string[];
                __fallbackIndex?: number;
                __fallbackTimer?: ReturnType<typeof setTimeout> | null;
            }
        ) => void;
        clearFallbackTimer: (
            el: HTMLImageElement & { __fallbackTimer?: ReturnType<typeof setTimeout> | null }
        ) => void;
        armFallbackTimer: (
            el: HTMLImageElement & {
                __fallbackList?: string[];
                __fallbackIndex?: number;
                __fallbackTimer?: ReturnType<typeof setTimeout> | null;
            }
        ) => void;
        useNextFallback: (
            el: HTMLImageElement & {
                __fallbackList?: string[];
                __fallbackIndex?: number;
                __fallbackTimer?: ReturnType<typeof setTimeout> | null;
            }
        ) => boolean;
        observeLazyFallbacks: (
            imgs: NodeListOf<
                HTMLImageElement & {
                    __fallbackList?: string[];
                    __fallbackIndex?: number;
                    __fallbackTimer?: ReturnType<typeof setTimeout> | null;
                }
            >
        ) => void;
    };
    /** Asset preloader testing export */
    __AssetPreloaderForTesting?: {
        AssetPreloader: unknown;
    };
    CDNLoader?: {
        preconnect: (urls: string[]) => void;
        loadScriptSequential: (
            urls: string[],
            attrs?: { defer?: boolean; async?: boolean }
        ) => Promise<void>;
        loadCssWithFallback: (urls: string[]) => Promise<void>;
    };
    __VendorLoaderForTesting?: {
        init: () => void;
        handleVendorLoaderError: (e: unknown) => void;
        logWarning: (msg: string, e?: unknown) => void;
    };
    skipWaiting?: () => Promise<void>;
    clients?: {
        claim: () => Promise<void>;
    };
    __swForTesting?: unknown;
    __MagneticNavForTesting?: {
        _resetCache: () => void;
    };
    __BlockNavigationForTesting?: {
        clampScrollTop: (value: number) => number;
        isEditableActive: () => boolean;
        shouldUseElement: (element: Element | null) => boolean;
        checkElementMatches: (element: Element) => boolean;
        shouldGroupWithLast: (element: Element, lastElement: Element | null) => boolean;
        getStartIndex: () => number;
        handleEscapeKey: (event: KeyboardEvent) => void;
        debounce: (fn: (...args: any[]) => void, delay: number) => (...args: any[]) => void;
        getIndexFromFallback: () => number;
        calculateNextIndex: (key: string) => number;
        scrollToIndex: (index: number) => void;
        performScroll: (
            target: HTMLElement,
            isTopSentinel: boolean,
            behavior: ScrollBehavior,
            isFirstContentBlock: boolean
        ) => void;
        resetCache: () => void;
    };
    __HoverPreviewForTesting?: unknown;
    ThumbHash?: unknown;
    ThumbHashInit?: {
        applyThumbHash: (el: HTMLElement, thumbHashDecoder?: unknown) => void;
        init: (container?: HTMLElement | Document, thumbHashDecoder?: unknown) => void;
    };
    __PageTransitionForTesting?: unknown;
    __ScrollRevealForTesting?: {
        _resetCache: () => void;
    };
    __LoadAnimationsForTesting?: {
        _resetCache: () => void;
    };
    __ambient?: { config: unknown; instance: unknown };
    AmbientTransitionController?: {
        playExit: () => void;
        playIntro: () => void;
        maybePlayIntro: () => void;
    };
    __AmbientForTesting?: {
        getConfig: Function;
        shouldSkip: Function;
        getAmbientParam: Function;
        metrics: Function;
    };
}

interface ExtendableEvent extends Event {
    waitUntil(f: Promise<unknown>): void;
}

interface FetchEvent extends ExtendableEvent {
    request: Request;
    respondWith(r: Promise<Response> | Response): void;
}

declare const process:
    | {
          stderr: { write: (msg: string) => void };
      }
    | undefined;
