import { describe, it, expect, afterEach } from 'vitest';
import {
    defaultNodeSystemInfo,
    NODE_USABLE_MEMORY_FRACTION,
    NodeCapabilitiesDetector,
    NodeSystemInfo,
    readCgroupCpuQuota,
    readCgroupMemoryLimit,
} from '../../src/utils/NodeCapabilitiesDetector.js';

const GiB = 1024 ** 3;

function system(overrides: Partial<NodeSystemInfo> = {}, files: Record<string, string> = {}): NodeSystemInfo {
    return {
        totalMemoryBytes: () => 16 * GiB,
        constrainedMemoryBytes: () => undefined,
        availableParallelism: () => 8,
        readFile: path => files[path],
        env: {},
        ...overrides,
    };
}

describe('NodeCapabilitiesDetector', () => {
    afterEach(() => {
        delete (globalThis as any).navigator?.gpu;
    });

    it('uses physical memory when there is no container limit', async () => {
        const profile = await new NodeCapabilitiesDetector(system()).getProfile();
        expect(profile.memoryGB).toBe(16);
        expect(profile.usableMemoryGB).toBeCloseTo(16 * NODE_USABLE_MEMORY_FRACTION);
        expect(profile.logicalCores).toBe(8);
        expect(profile.capabilities).toMatchObject({ hasWebGPU: false, hasWasmSIMD: true });
        expect(profile.ramBandwidthGBs).toBe(30);
    });

    it('uses the container limit from process.constrainedMemory() instead of host RAM', () => {
        const detector = new NodeCapabilitiesDetector(system({ constrainedMemoryBytes: () => 2 * GiB }));
        expect(detector.getMemoryGB()).toBe(2);
    });

    it('ignores "unlimited" constraint values larger than physical memory', () => {
        const detector = new NodeCapabilitiesDetector(system({ constrainedMemoryBytes: () => 2 ** 62 }));
        expect(detector.getMemoryGB()).toBe(16);
        expect(new NodeCapabilitiesDetector(system({ constrainedMemoryBytes: () => 0 })).getMemoryGB()).toBe(16);
    });

    it('reads cgroup files when constrainedMemory() is unavailable', () => {
        const v2 = new NodeCapabilitiesDetector(system({}, { '/sys/fs/cgroup/memory.max': `${4 * GiB}\n` }));
        expect(v2.getMemoryGB()).toBe(4);
        const v1 = new NodeCapabilitiesDetector(system({}, { '/sys/fs/cgroup/memory/memory.limit_in_bytes': `${3 * GiB}` }));
        expect(v1.getMemoryGB()).toBe(3);
    });

    it('caps CPUs at the cgroup quota (docker --cpus)', () => {
        expect(new NodeCapabilitiesDetector(system({}, { '/sys/fs/cgroup/cpu.max': '150000 100000' })).getLogicalCores()).toBe(2);
        expect(new NodeCapabilitiesDetector(system({}, { '/sys/fs/cgroup/cpu.max': 'max 100000' })).getLogicalCores()).toBe(8);
        expect(new NodeCapabilitiesDetector(system({}, {
            '/sys/fs/cgroup/cpu/cpu.cfs_quota_us': '100000',
            '/sys/fs/cgroup/cpu/cpu.cfs_period_us': '100000',
        })).getLogicalCores()).toBe(1);
        expect(new NodeCapabilitiesDetector(system({ availableParallelism: () => 0 })).getLogicalCores()).toBe(1);
    });

    it('lets ULTIMATE_AI_CONNECTOR_MEMORY_GB and ULTIMATE_AI_CONNECTOR_CPUS override detection', () => {
        const detector = new NodeCapabilitiesDetector(system({ env: { ULTIMATE_AI_CONNECTOR_MEMORY_GB: '6', ULTIMATE_AI_CONNECTOR_CPUS: '3' } }));
        expect(detector.getMemoryGB()).toBe(6);
        expect(detector.getLogicalCores()).toBe(3);
        expect(detector.getRecommendedThreadCount()).toBe(2);
        const invalid = new NodeCapabilitiesDetector(system({ env: { ULTIMATE_AI_CONNECTOR_MEMORY_GB: 'abc', ULTIMATE_AI_CONNECTOR_CPUS: '0' } }));
        expect(invalid.getMemoryGB()).toBe(16);
        expect(invalid.getLogicalCores()).toBe(8);
    });

    it('checks memory sufficiency against the effective limit', async () => {
        const detector = new NodeCapabilitiesDetector(system({ constrainedMemoryBytes: () => 2 * GiB }));
        await expect(detector.hasSufficientMemory(1.5)).resolves.toBe(true);
        await expect(detector.hasSufficientMemory(4)).resolves.toBe(false);
    });

    it('detects a WebGPU polyfill on globalThis.navigator', async () => {
        const nav = ((globalThis as any).navigator ??= {});
        nav.gpu = { requestAdapter: async () => ({}) };
        await expect(new NodeCapabilitiesDetector(system()).canRunWebGPU()).resolves.toBe(true);
        nav.gpu = { requestAdapter: async () => null };
        await expect(new NodeCapabilitiesDetector(system()).canRunWebGPU()).resolves.toBe(false);
        nav.gpu = { requestAdapter: async () => { throw new Error('no'); } };
        await expect(new NodeCapabilitiesDetector(system()).canRunWebGPU()).resolves.toBe(false);
    });

    it('default system info works on this machine', async () => {
        expect(defaultNodeSystemInfo.totalMemoryBytes()).toBeGreaterThan(0);
        expect(defaultNodeSystemInfo.availableParallelism()).toBeGreaterThan(0);
        expect(defaultNodeSystemInfo.readFile('/definitely/missing')).toBeUndefined();
        const profile = await new NodeCapabilitiesDetector().getProfile();
        expect(profile.memoryGB).toBeGreaterThan(0);
        expect(profile.memoryGB).toBeLessThanOrEqual(defaultNodeSystemInfo.totalMemoryBytes() / GiB);
    });
});

describe('cgroup parsers', () => {
    it('handle unlimited and malformed values', () => {
        expect(readCgroupMemoryLimit({ readFile: p => (p.endsWith('memory.max') ? 'max' : undefined) })).toBeUndefined();
        expect(readCgroupMemoryLimit({ readFile: p => (p.endsWith('memory.max') ? 'garbage' : undefined) })).toBeUndefined();
        expect(readCgroupMemoryLimit({ readFile: p => (p.endsWith('limit_in_bytes') ? '9223372036854771712' : undefined) })).toBeUndefined();
        expect(readCgroupMemoryLimit({ readFile: () => undefined })).toBeUndefined();
        expect(readCgroupCpuQuota({ readFile: p => (p.endsWith('cpu.max') ? '0 100000' : undefined) })).toBeUndefined();
        expect(readCgroupCpuQuota({ readFile: p => (p.endsWith('cfs_quota_us') ? '-1' : undefined) })).toBeUndefined();
        expect(readCgroupCpuQuota({ readFile: () => undefined })).toBeUndefined();
    });
});
