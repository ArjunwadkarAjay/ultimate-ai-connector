/**
 * The device matrix: every device class ultimate-ai-connector promises to support, and the tier, model and
 * engine the router must pick for it. The same table drives three test layers:
 *
 *   1. Unit tests (vitest)          — real capability detectors with stubbed platform APIs
 *   2. Container tests (Docker)     — real `docker run --memory/--cpus` limits, real Node detection
 *   3. Browser e2e tests (Playwright) — real Chromium with spoofed navigator.deviceMemory / WebGPU
 *
 * If you change the catalog or the tier rules, update the expectations here and all three layers follow.
 */

export interface Expectation {
    tier: 0 | 1 | 2 | 3 | 4;
    modelId: string;
    engine: 'wasm' | 'webgpu' | 'node-native';
    /** WebLLM build expected on WebGPU (f16 vs f32), when it matters for the case. */
    mlcModelId?: string;
}

export interface BrowserGpu {
    /** Adapter description used for the bandwidth lookup, e.g. "NVIDIA GeForce RTX 4090". */
    description: string;
    vendor?: string;
    maxStorageBufferBindingSize?: number;
    /** Adapter features; defaults to ['shader-f16']. Pass [] for GPUs without f16. */
    features?: string[];
    isFallbackAdapter?: boolean;
}

export interface BrowserDeviceCase {
    name: string;
    /** navigator.deviceMemory (browsers round to 0.25 … 8). null = hidden, as in Safari and Firefox. */
    deviceMemory: number | null;
    hardwareConcurrency: number;
    /** null = no WebGPU (navigator.gpu missing). */
    gpu: BrowserGpu | null;
    userAgent?: string;
    /** User-Agent Client Hints; null = not supported (Safari, Firefox). */
    userAgentData?: { brands: Array<{ brand: string; version: string }>; mobile: boolean; platform: string } | null;
    connection?: { effectiveType?: string; saveData?: boolean; downlink?: number };
    storage?: { quotaGB: number; usageGB: number };
    battery?: { charging: boolean; level: number };
    expect: Expectation;
}

/**
 * Install fake browser APIs for a device case. Self-contained (no outer references) so Playwright
 * can serialise it into the page with addInitScript; unit tests call it on happy-dom's navigator.
 */
export function applyDeviceStubs(d: BrowserDeviceCase, target: any): void {
    const define = (obj: any, key: string, value: unknown) =>
        Object.defineProperty(obj, key, { get: () => value, configurable: true });
    define(target, 'deviceMemory', d.deviceMemory === null ? undefined : d.deviceMemory);
    define(target, 'hardwareConcurrency', d.hardwareConcurrency);
    if (d.userAgent) define(target, 'userAgent', d.userAgent);
    if (d.userAgentData === null) define(target, 'userAgentData', undefined);
    else if (d.userAgentData) {
        define(target, 'userAgentData', { ...d.userAgentData, getHighEntropyValues: async () => ({ architecture: 'arm', bitness: '64' }) });
    }
    const gpu = d.gpu;
    define(target, 'gpu', gpu ? {
        requestAdapter: async () => ({
            features: new Set(gpu.features ?? ['shader-f16']),
            limits: { maxStorageBufferBindingSize: gpu.maxStorageBufferBindingSize ?? 2 ** 30, maxBufferSize: 2 ** 31, maxComputeInvocationsPerWorkgroup: 256 },
            info: { description: gpu.description, vendor: gpu.vendor ?? '', architecture: '', isFallbackAdapter: gpu.isFallbackAdapter ?? false },
        }),
    } : undefined);
    if (d.connection) define(target, 'connection', d.connection);
    if (d.storage) {
        const storage = d.storage;
        define(target, 'storage', {
            estimate: async () => ({ quota: storage.quotaGB * 1024 ** 3, usage: storage.usageGB * 1024 ** 3 }),
            persisted: async () => false,
        });
    }
    if (d.battery) {
        const battery = d.battery;
        define(target, 'getBattery', async () => battery);
    }
}

export interface NodeDeviceCase {
    name: string;
    /** Container memory limit in MiB (`docker run --memory=<n>m`). */
    memoryMB: number;
    /** Container CPU quota (`docker run --cpus=<n>`). */
    cpus: number;
    expect: Expectation;
}

const MB = 1024 * 1024;

export const BROWSER_DEVICES: BrowserDeviceCase[] = [
    {
        name: 'low-end phone (2GB, no WebGPU)',
        deviceMemory: 2,
        hardwareConcurrency: 4,
        gpu: null,
        expect: { tier: 0, modelId: 'smollm2-360m-instruct', engine: 'wasm' },
    },
    {
        name: 'budget laptop or Safari/Firefox default (4GB, no WebGPU)',
        deviceMemory: 4,
        hardwareConcurrency: 4,
        gpu: null,
        expect: { tier: 1, modelId: 'qwen2.5-0.5b-instruct', engine: 'wasm' },
    },
    {
        name: 'budget laptop with WebGPU (4GB, Intel UHD)',
        deviceMemory: 4,
        hardwareConcurrency: 8,
        gpu: { description: 'Intel UHD Graphics 620', maxStorageBufferBindingSize: 1024 * MB },
        expect: { tier: 1, modelId: 'qwen2.5-0.5b-instruct', engine: 'webgpu' },
    },
    {
        name: 'desktop without WebGPU (8GB)',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: null,
        expect: { tier: 2, modelId: 'qwen2.5-1.5b-instruct', engine: 'wasm' },
    },
    {
        name: 'laptop with integrated GPU (8GB, Intel Iris Xe)',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: { description: 'Intel Iris Xe Graphics', maxStorageBufferBindingSize: 2048 * MB },
        expect: { tier: 3, modelId: 'llama-3.2-3b-instruct', engine: 'webgpu' },
    },
    {
        name: 'gaming PC (8GB+, RTX 4090)',
        deviceMemory: 8,
        hardwareConcurrency: 16,
        gpu: { description: 'NVIDIA GeForce RTX 4090', maxStorageBufferBindingSize: 2048 * MB, features: ['shader-f16'] },
        expect: { tier: 4, modelId: 'phi-3.5-mini-instruct', engine: 'webgpu' },
    },
    {
        name: 'Apple M2 Max (8GB+, unified memory)',
        deviceMemory: 8,
        hardwareConcurrency: 12,
        gpu: { description: 'Apple M2 Max', maxStorageBufferBindingSize: 2048 * MB, features: ['shader-f16'] },
        expect: { tier: 4, modelId: 'phi-3.5-mini-instruct', engine: 'webgpu' },
    },
    {
        name: 'iPhone, Safari (memory hidden, Apple GPU, mobile)',
        deviceMemory: null,
        hardwareConcurrency: 6,
        gpu: { description: 'Apple A17 Pro GPU', vendor: 'apple' },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
        userAgentData: null,
        expect: { tier: 1, modelId: 'qwen2.5-0.5b-instruct', engine: 'webgpu' },
    },
    {
        name: 'Android flagship, Chrome (8GB, Adreno 750) capped at mobile tier',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: { description: 'Adreno (TM) 750', vendor: 'qualcomm' },
        userAgentData: { brands: [{ brand: 'Google Chrome', version: '131' }], mobile: true, platform: 'Android' },
        expect: { tier: 2, modelId: 'qwen2.5-1.5b-instruct', engine: 'webgpu' },
    },
    {
        name: 'GPU without shader-f16 gets the f32 WebLLM build',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: { description: 'Intel Iris Xe Graphics', features: [] },
        expect: { tier: 3, modelId: 'llama-3.2-3b-instruct', engine: 'webgpu', mlcModelId: 'Llama-3.2-3B-Instruct-q4f32_1-MLC' },
    },
    {
        name: 'software WebGPU adapter (SwiftShader, VMs, CI) is ignored',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: { description: 'SwiftShader Device (Subzero)', isFallbackAdapter: true },
        expect: { tier: 2, modelId: 'qwen2.5-1.5b-instruct', engine: 'wasm' },
    },
    {
        name: 'Save-Data enabled limits the download size',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: null,
        connection: { effectiveType: '4g', saveData: true },
        expect: { tier: 2, modelId: 'qwen2.5-0.5b-instruct', engine: 'wasm' },
    },
    {
        name: 'almost-full browser storage only fits a small model',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: null,
        storage: { quotaGB: 1, usageGB: 0.5 },
        expect: { tier: 2, modelId: 'smollm2-360m-instruct', engine: 'wasm' },
    },
    {
        name: 'low battery steps down a tier',
        deviceMemory: 8,
        hardwareConcurrency: 16,
        gpu: { description: 'NVIDIA GeForce RTX 4090' },
        battery: { charging: false, level: 0.12 },
        expect: { tier: 3, modelId: 'llama-3.2-3b-instruct', engine: 'webgpu' },
    },
    {
        name: 'Firefox desktop (memory hidden, no WebGPU)',
        deviceMemory: null,
        hardwareConcurrency: 8,
        gpu: null,
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
        userAgentData: null,
        expect: { tier: 1, modelId: 'qwen2.5-0.5b-instruct', engine: 'wasm' },
    },
    {
        name: 'unusable WebGPU (64MB buffer limit) falls back to CPU',
        deviceMemory: 8,
        hardwareConcurrency: 8,
        gpu: { description: 'Generic Adapter', maxStorageBufferBindingSize: 64 * MB },
        expect: { tier: 2, modelId: 'qwen2.5-1.5b-instruct', engine: 'wasm' },
    },
];

export const NODE_DEVICES: NodeDeviceCase[] = [
    { name: '512MB container', memoryMB: 512, cpus: 1, expect: { tier: 0, modelId: 'smollm2-135m-instruct', engine: 'node-native' } },
    { name: '1GB container', memoryMB: 1024, cpus: 1, expect: { tier: 0, modelId: 'smollm2-360m-instruct', engine: 'node-native' } },
    { name: '2GB container', memoryMB: 2048, cpus: 1, expect: { tier: 1, modelId: 'qwen2.5-1.5b-instruct', engine: 'node-native' } },
    { name: '4GB container', memoryMB: 4096, cpus: 2, expect: { tier: 2, modelId: 'llama-3.2-3b-instruct', engine: 'node-native' } },
    { name: '6GB container', memoryMB: 6144, cpus: 2, expect: { tier: 3, modelId: 'llama-3.2-3b-instruct', engine: 'node-native' } }, // tier-3 model (7B) does not fit: tier-2 model
    { name: '8GB container', memoryMB: 8192, cpus: 4, expect: { tier: 3, modelId: 'qwen2.5-7b-instruct', engine: 'node-native' } },
    { name: '16GB server', memoryMB: 16384, cpus: 4, expect: { tier: 4, modelId: 'llama-3.1-8b-instruct', engine: 'node-native' } },
];
