import type { Plugin } from 'vite';
/** COOP/COEP headers: needed for SharedArrayBuffer (multi-threaded WASM) and precise memory measurement. */
export declare const crossOriginIsolationHeaders: {
    'Cross-Origin-Opener-Policy': string;
    'Cross-Origin-Embedder-Policy': string;
};
/**
 * Static hosts such as GitHub Pages cannot send COOP/COEP headers. For production builds this
 * plugin ships coi-serviceworker (MIT), which re-serves the page with those headers after the
 * first load. The dev and preview servers send the headers directly.
 */
export declare function crossOriginIsolation(): Plugin;
