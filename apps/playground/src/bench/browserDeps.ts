import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import type { BenchDeps } from './runner';

/** Real browser implementations of the benchmark dependencies. */
export const browserDeps: BenchDeps = {
    createLLM: options => new UltimateAIConnector(options as any),
    // The same engine runs tasks; the benchmark drives the task's own engine to time load and run separately.
    createTask: (task, options) => new UltimateAIConnector({ logger: false, tasks: { [task]: options } }).task(task as any),
    async detect() {
        const probe = new UltimateAIConnector({ logger: false });
        await probe.initialize({ dryRun: true });
        const config = probe.getResolvedConfig()!;
        return {
            tier: config.tier as 0 | 1 | 2 | 3 | 4,
            hasWebGPU: config.device.hasWebGPU,
            summary: {
                tierName: config.tierName,
                browser: config.device.browser,
                gpu: config.device.gpu,
                memoryGB: config.device.totalMemoryGB,
                cores: config.device.logicalCores,
                crossOriginIsolated: (globalThis as any).crossOriginIsolated === true,
                userAgent: navigator.userAgent,
            },
        };
    },
    async fetchBytes(url) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to fetch benchmark input (${response.status}): ${url}`);
        return new Uint8Array(await response.arrayBuffer());
    },
    now: () => performance.now(),
    async memoryMB() {
        const p = performance as any;
        if (typeof p.measureUserAgentSpecificMemory === 'function' && (globalThis as any).crossOriginIsolated) {
            try {
                const measurement = await Promise.race([
                    p.measureUserAgentSpecificMemory(),
                    new Promise(resolve => setTimeout(() => resolve(null), 20_000)),
                ]) as { bytes: number } | null;
                if (measurement) return Math.round(measurement.bytes / 1024 / 1024);
            } catch {
                // Chrome can expose the method yet refuse to measure ("not available", e.g. in headless CI):
                // memory is an optional metric, so fall back instead of failing the run.
            }
        }
        return p.memory?.usedJSHeapSize ? Math.round(p.memory.usedJSHeapSize / 1024 / 1024) : undefined;
    },
};
