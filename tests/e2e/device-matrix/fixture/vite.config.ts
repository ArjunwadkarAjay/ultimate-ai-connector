import path from 'path';
import { defineConfig } from 'vite';

const root = path.resolve(__dirname, '../../../..');
const crossOriginIsolation = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
    root: __dirname,
    resolve: {
        alias: {
            '@ultimate-ai-connector/browser': path.join(root, 'packages/browser/dist/index.js'),
        },
    },
    server: { port: 4173, strictPort: true, headers: crossOriginIsolation, fs: { allow: [root] } },
    optimizeDeps: { exclude: ['@ultimate-ai-connector/browser', '@wllama/wllama'] },
    worker: { format: 'es' },
});
