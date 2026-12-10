// Type-only declaration shim for the vendored custom-cursor module
// (`cursor.js`, third-party and excluded from checking). TypeScript resolves
// `./vendor/cursor.js` imports to this file, so the vendored implementation
// never enters the `tsc --checkJs` program. Scoped to the API surface used by
// first-party code. Never shipped — consumed by `tsc --checkJs` only; the
// implementation in `cursor.js` is unchanged.

export interface CustomCursorOptions {
    root?: HTMLElement;
    hoverTargets?: string;
    className?: string;
    hoverClass?: string;
    followEase?: number;
    fadeEase?: number;
    hoverScale?: number;
}

export class CustomCursor {
    constructor(options?: CustomCursorOptions);
    disabled: boolean;
    root: HTMLElement;
    hoverTargets: string;
    element: HTMLDivElement;
    persistPosition: { x: number; y: number } | null;
    flushStoredPosition(): void;
    destroy(): void;
}

export interface InitCursorOptions {
    cursor?: CustomCursorOptions;
}

export function initCursor(options?: InitCursorOptions): { cursor: CustomCursor | null };
