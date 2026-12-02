import { defineConfig } from 'vite';
import { crossOriginIsolation } from '../shared/vite-coi';

export default defineConfig({
    base: process.env.BASE_PATH ?? '/',
    plugins: [crossOriginIsolation()],
    // Keep the engine's worker URLs intact (pre-bundling would move them).
    optimizeDeps: { exclude: ['@ultimate-ai-connector/browser', '@wllama/wllama', '@huggingface/transformers'] },
    worker: { format: 'es' },
});
