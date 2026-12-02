import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserCapabilitiesDetector } from '../../src/utils/BrowserCapabilitiesDetector.js';

describe('BrowserCapabilitiesDetector', () => {
    beforeEach(() => {
        vi.unstubAllGlobals();
        // Mock navigator
        vi.stubGlobal('navigator', {
            gpu: undefined,
            deviceMemory: 8,
            hardwareConcurrency: 8
        });
    });

    it('detects WASM SIMD on runtimes that support it (regression: the probe module was malformed)', async () => {
        const profile = await new BrowserCapabilitiesDetector().getProfile();
        expect(profile.capabilities.hasWasmSIMD).toBe(true);
    });

    it('should detect WebGPU when available', async () => {
        const detector = new BrowserCapabilitiesDetector();
        (globalThis.navigator as any).gpu = {
            requestAdapter: vi.fn().mockResolvedValue({
                limits: {
                    maxStorageBufferBindingSize: 1024,
                    maxComputeInvocationsPerWorkgroup: 256
                }
            })
        };

        const profile = await detector.getProfile();
        expect(profile.capabilities.hasWebGPU).toBe(true);
        expect(profile.capabilities.maxStorageBufferBindingSize).toBe(1024);
    });

    it('should handle WebGPU missing (critical path)', async () => {
        const detector = new BrowserCapabilitiesDetector();
        (globalThis.navigator as any).gpu = undefined;

        const profile = await detector.getProfile();
        expect(profile.capabilities.hasWebGPU).toBe(false);
    });

    it('should handle requestAdapter failure (non-critical path)', async () => {
        const detector = new BrowserCapabilitiesDetector();
        (globalThis.navigator as any).gpu = {
            requestAdapter: vi.fn().mockResolvedValue(null)
        };

        const profile = await detector.getProfile();
        expect(profile.capabilities.hasWebGPU).toBe(false);
    });

    it('should detect memory correctly', async () => {
        const detector = new BrowserCapabilitiesDetector();
        (globalThis.navigator as any).deviceMemory = 4;

        const profile = await detector.getProfile();
        expect(profile.memoryGB).toBe(4);
    });

    it('should fallback to 4GB if deviceMemory is unknown', async () => {
        const detector = new BrowserCapabilitiesDetector();
        vi.stubGlobal('navigator', { ...navigator, deviceMemory: undefined });

        const profile = await detector.getProfile();
        expect(profile.memoryGB).toBe(4);
    });
});
