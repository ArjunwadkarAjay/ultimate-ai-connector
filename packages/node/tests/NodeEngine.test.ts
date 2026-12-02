import { describe, it, expect } from 'vitest';
import { HttpApiEngine } from '@ultimate-ai-connector/core';
import { createNodeEngine, loadNodeTransformers, NodeEngine } from '../src/NodeEngine.js';
import { NodeNativeEngine } from '../src/engines/NodeNativeEngine.js';
import { NodeCapabilitiesDetector, NodeSystemInfo } from '../src/utils/NodeCapabilitiesDetector.js';
import { NODE_DEVICES } from '../../../tests/fixtures/device-matrix.js';

const MiB = 1024 * 1024;

/** A host with 64GB RAM and 32 CPUs running inside a container with the given cgroup limits. */
function containerSystem(memoryMB: number, cpus: number): NodeSystemInfo {
    return {
        totalMemoryBytes: () => 64 * 1024 * MiB,
        constrainedMemoryBytes: () => memoryMB * MiB,
        availableParallelism: () => 32,
        readFile: path => (path === '/sys/fs/cgroup/cpu.max' ? `${cpus * 100000} 100000` : undefined),
        env: {},
    };
}

describe('createNodeEngine', () => {
    it('maps engine types to implementations', () => {
        expect(createNodeEngine('node-native')).toBeInstanceOf(NodeNativeEngine);
        expect(() => createNodeEngine('node-rwkv')).toThrow(/not available in Node.js/);
        expect(createNodeEngine('http-api')).toBeInstanceOf(HttpApiEngine);
        expect(() => createNodeEngine('webgpu')).toThrow(/not available in Node.js/);
    });
});

describe('NodeEngine device matrix (simulated containers)', () => {
    it.each(NODE_DEVICES)('$name → tier $expect.tier, $expect.modelId', async device => {
        const engine = new NodeEngine({
            logger: false,
            capabilitiesDetector: new NodeCapabilitiesDetector(containerSystem(device.memoryMB, device.cpus)),
        });
        await engine.initialize({ dryRun: true });
        const config = engine.getResolvedConfig()!;

        expect(config.platform).toBe('node');
        expect(config.tier).toBe(device.expect.tier);
        expect(config.model.id).toBe(device.expect.modelId);
        expect(config.engine).toBe(device.expect.engine);
        expect(config.device.totalMemoryGB).toBeCloseTo(device.memoryMB / 1024, 5);
        expect(config.device.logicalCores).toBe(device.cpus);
        expect(config.performance.compatibilityPassed).toBe(true);
        expect(config.performance.effectiveMemoryRequiredGB).toBeLessThanOrEqual(device.memoryMB / 1024);
        expect(config.resolvedModelUrl).toMatch(/^https:\/\/huggingface\.co\/.+\.gguf\?download=true$/);
    });

    it('uses the real detector by default', () => {
        expect((new NodeEngine() as any).options.capabilitiesDetector).toBeInstanceOf(NodeCapabilitiesDetector);
    });
});

describe('NodeEngine runs every task with one object', () => {
    const inContainer = (memoryMB: number, options: ConstructorParameters<typeof NodeEngine>[0] = {}) =>
        new NodeEngine({ logger: false, capabilitiesDetector: new NodeCapabilitiesDetector(containerSystem(memoryMB, 2)), ...options });

    it('provides transformers.js lazily', () => {
        expect((new NodeEngine() as any).options.transformers).toBe(loadNodeTransformers);
    });

    it('sizes task models to the container, on the CPU', async () => {
        expect(await inContainer(1024).prepare('speech-to-text', { dryRun: true })).toMatchObject({ platform: 'node', tier: 0, model: { id: 'whisper-tiny' }, device: 'cpu' });
        expect((await inContainer(8192).prepare('speech-to-text', { dryRun: true })).model.id).toBe('whisper-small');
        const support = await inContainer(8192).getTaskSupport();
        expect(support['text-to-image'].supported).toBe(false);
    });

    it('takes a family or a model per tier, for text and for tasks', async () => {
        const llama = inContainer(2048, { family: 'llama', tasks: { embeddings: { family: 'e5' } } });
        await llama.initialize({ dryRun: true });
        expect(llama.getResolvedConfig()!.model.id).toBe('llama-3.2-1b-instruct');
        expect((await llama.prepare('embeddings', { dryRun: true })).model.id).toBe('multilingual-e5-small');

        const picked = inContainer(16384, { tierModels: { 4: 'qwen2.5-7b-instruct' } });
        await picked.initialize({ dryRun: true });
        expect(picked.getResolvedConfig()).toMatchObject({ tier: 4, model: { id: 'qwen2.5-7b-instruct' }, urlSource: 'tier-override' });
    });
});
