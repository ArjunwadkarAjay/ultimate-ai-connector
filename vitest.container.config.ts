import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/container/**/*.container.test.ts'],
        environment: 'node',
        testTimeout: 180_000,
        hookTimeout: 180_000,
        // Containers are heavy; run them one at a time for stable resource measurements.
        fileParallelism: false,
        maxConcurrency: 1,
    },
});
