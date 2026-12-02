import { describe, expect, it } from 'vitest';
import { getDeviceTier, getModelSearchSpec, TIER_CONTEXT_WINDOW, TIER_MEMORY_LIMITS_GB, TIER_NAMES } from '../../src/utils/ModelRegistry.js';

describe('ModelRegistry', () => {
    it('maps browser usable memory to tiers 0–2 (tiers 3–4 need WebGPU)', () => {
        expect(getDeviceTier(0.75, 'browser')).toBe(0);
        expect(getDeviceTier(1.5, 'browser')).toBe(0);
        expect(getDeviceTier(3, 'browser')).toBe(1);
        expect(getDeviceTier(6, 'browser')).toBe(2);
        expect(getDeviceTier(48, 'browser')).toBe(4);
    });

    it('maps node usable memory to tiers 0–4', () => {
        expect(getDeviceTier(0.35, 'node')).toBe(0);
        expect(getDeviceTier(1, 'node')).toBe(0);
        expect(getDeviceTier(1.4, 'node')).toBe(1);
        expect(getDeviceTier(2.8, 'node')).toBe(2);
        expect(getDeviceTier(5.6, 'node')).toBe(3);
        expect(getDeviceTier(11.2, 'node')).toBe(4);
    });

    it('defaults to the browser platform', () => {
        expect(getDeviceTier(3)).toBe(getDeviceTier(3, 'browser'));
    });

    it('has increasing thresholds, names and context windows for every tier', () => {
        for (const limits of Object.values(TIER_MEMORY_LIMITS_GB)) {
            for (let i = 1; i < limits.length; i++) expect(limits[i]).toBeGreaterThanOrEqual(limits[i - 1]);
        }
        for (const tier of [0, 1, 2, 3, 4] as const) {
            expect(TIER_NAMES[tier]).toContain(`Tier ${tier}`);
            expect(TIER_CONTEXT_WINDOW.browser[tier]).toBeGreaterThan(0);
            expect(TIER_CONTEXT_WINDOW.node[tier]).toBeGreaterThanOrEqual(TIER_CONTEXT_WINDOW.browser[tier]);
        }
    });

    it('derives discovery bounds around a known-good model', () => {
        const spec = getModelSearchSpec({
            id: 'qwen2.5-1.5b-instruct', name: 'Qwen', family: 'Qwen', parametersBillion: 1.5,
            quantizationBits: 4, modelSizeGB: 1.12, contextWindow: 4096,
        });
        expect(spec).toEqual({
            family: 'qwen', minParametersBillion: 0.75, maxParametersBillion: 2.25,
            quantizationBits: 4, maxModelSizeGB: 1.4, contextWindow: 4096,
        });
        expect(getModelSearchSpec({ ...spec, id: 'x', name: 'x', parametersBillion: 1, modelSizeGB: 1 }, 'Llama').family).toBe('llama');
    });
});
