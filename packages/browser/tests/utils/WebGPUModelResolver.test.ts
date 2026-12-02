import { describe, expect, it } from 'vitest';
import type { DeviceProfile } from '@ultimate-ai-connector/core';
import type { ModelRecord } from '@mlc-ai/web-llm';
import type { ModelSearchSpec } from '@ultimate-ai-connector/core';

const tier2Search: ModelSearchSpec = {
    family: 'qwen',
    minParametersBillion: 0.5,
    maxParametersBillion: 2,
    quantizationBits: 4,
    maxModelSizeGB: 0.85,
    contextWindow: 4096,
};
import { resolveMlcModel } from '../../src/utils/resolve-mlc-model.js';

const profile: DeviceProfile = {
    memoryGB: 8,
    usableMemoryGB: 6,
    logicalCores: 8,
    capabilities: {
        hasWebGPU: true,
        hasWasmSIMD: true,
        hasSharedArrayBuffer: true,
        maxStorageBufferBindingSize: 4 * 1024 * 1024 * 1024,
    },
};

function modelRecord(modelId: string, vramRequiredMB: number): ModelRecord {
    return {
        model: `https://huggingface.co/mlc-ai/${modelId}`,
        model_id: modelId,
        model_lib: `https://models.example.test/${modelId}.wasm`,
        vram_required_MB: vramRequiredMB,
        overrides: { context_window_size: 4096 },
    };
}

describe('WebGPUModelResolver', () => {
    it('selects a matching MLC model and returns its Hugging Face URL and model library', async () => {
        const result = resolveMlcModel([
            modelRecord('Qwen2.5-0.5B-Instruct-q4f16_1-MLC', 945),
            modelRecord('Qwen2.5-1.5B-Instruct-q4f16_1-MLC', 1600),
            modelRecord('Llama-3.2-1B-Instruct-q4f16_1-MLC', 1100),
            modelRecord('Qwen2.5-3B-Instruct-q4f16_1-MLC', 2400),
        ], tier2Search, profile.usableMemoryGB!, profile.capabilities.webgpuFeatures,
        profile.capabilities.maxStorageBufferBindingSize);

        expect(result?.model.family).toBe('qwen');
        expect(result?.model.parametersBillion).toBe(1.5);
        expect(result?.model.modelUrl).toContain('huggingface.co/mlc-ai/');
        expect(result?.record.model_lib).toContain('.wasm');
        expect(result?.model.contextWindow).toBe(4096);
    });

    it('rejects MLC models that exceed the platform usable-memory budget', async () => {
        const result = resolveMlcModel([
            modelRecord('Qwen2.5-0.5B-Instruct-q4f16_1-MLC', 945),
        ], tier2Search, 0.5, profile.capabilities.webgpuFeatures,
        profile.capabilities.maxStorageBufferBindingSize);

        expect(result).toBeNull();
    });
});
