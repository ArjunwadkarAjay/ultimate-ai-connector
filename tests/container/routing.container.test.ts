/**
 * Container tests: prove the router reads real cgroup limits (not the host's RAM/CPUs) and picks
 * the expected model for each device class. Requires Docker and a prior `pnpm build`.
 *
 *   pnpm test:container
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NODE_DEVICES } from '../fixtures/device-matrix.js';
import { dockerAvailable, dockerRun, HOST_CPUS, HOST_MEMORY_MB, REPO_ROOT } from './docker.js';

const hasDocker = dockerAvailable();
const built = existsSync(path.join(REPO_ROOT, 'packages/node/dist/index.js'));
if (!built) throw new Error('Run `pnpm build` before the container tests.');

const probe = (memoryMB: number, cpus: number, image?: string) =>
    JSON.parse(dockerRun(['node', 'tests/container/probe.mjs'], { memoryMB, cpus, image }).trim().split('\n').at(-1)!);

describe.skipIf(!hasDocker)('routing inside resource-limited containers', () => {
    const runnable = NODE_DEVICES.filter(d => d.memoryMB < HOST_MEMORY_MB * 0.9 && d.cpus <= HOST_CPUS);
    const skipped = NODE_DEVICES.filter(d => !runnable.includes(d));

    it.each(runnable)('$name (--memory=$memoryMB m --cpus=$cpus) → $expect.modelId', device => {
        const result = probe(device.memoryMB, device.cpus);
        expect(result.detectedMemoryGB).toBeCloseTo(device.memoryMB / 1024, 2);
        expect(result.detectedCores).toBe(device.cpus);
        expect(result.tier).toBe(device.expect.tier);
        expect(result.modelId).toBe(device.expect.modelId);
        expect(result.engine).toBe(device.expect.engine);
        expect(result.compatibilityPassed).toBe(true);
        expect(result.effectiveMemoryRequiredGB).toBeLessThanOrEqual(device.memoryMB / 1024);
        expect(result.warnings).toEqual([]);
    }, 180_000);

    it.skipIf(skipped.length === 0)(`host too small for: ${skipped.map(d => d.name).join(', ') || 'none'}`, () => {
        // Reported so a skipped case is visible in CI output instead of silently missing.
        expect(skipped.length).toBeGreaterThan(0);
    });

    it.each(['node:20-slim', 'node:24-slim'])('detects limits on %s too', image => {
        const result = probe(2048, 1, image);
        expect(result.detectedMemoryGB).toBeCloseTo(2, 2);
        expect(result.detectedCores).toBe(1);
        expect(result.modelId).toBe('qwen2.5-1.5b-instruct');
    }, 300_000);
});
