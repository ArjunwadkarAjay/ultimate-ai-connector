import { readFileSync } from 'fs';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

/** COOP/COEP headers: needed for SharedArrayBuffer (multi-threaded WASM) and precise memory measurement. */
export const crossOriginIsolationHeaders = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
};

/**
 * Static hosts such as GitHub Pages cannot send COOP/COEP headers. For production builds this
 * plugin ships coi-serviceworker (MIT), which re-serves the page with those headers after the
 * first load. The dev and preview servers send the headers directly.
 */
// Typed loosely: each app may resolve its own copy of Vite, whose Plugin types are not interchangeable.
export function crossOriginIsolation(): any {
    return {
        name: 'ultimate-ai-connector-cross-origin-isolation',
        config: () => ({ server: { headers: crossOriginIsolationHeaders }, preview: { headers: crossOriginIsolationHeaders } }),
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'coi-serviceworker.js',
                source: readFileSync(require.resolve('coi-serviceworker/coi-serviceworker.min.js'), 'utf8'),
            });
        },
        transformIndexHtml: {
            order: 'pre',
            handler(_html: string, ctx: { server?: unknown }) {
                // Only built pages need the service worker; the dev server already sends the headers.
                if (ctx.server) return [];
                return [{ tag: 'script', attrs: { src: './coi-serviceworker.js' }, injectTo: 'head-prepend' }];
            },
        },
    };
}
