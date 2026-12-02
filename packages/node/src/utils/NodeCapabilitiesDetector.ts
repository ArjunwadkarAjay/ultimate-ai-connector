import { AbstractCapabilitiesDetector, DeviceProfile, PerformanceEstimator } from '@ultimate-ai-connector/core';
import { readFileSync } from 'fs';
import * as os from 'os';

const GiB = 1024 * 1024 * 1024;

/** System calls used for detection, injectable so container behaviour can be unit tested. */
export interface NodeSystemInfo {
    totalMemoryBytes(): number;
    /** cgroup / container memory limit in bytes, or undefined/0 when unlimited. */
    constrainedMemoryBytes(): number | undefined;
    /** CPUs this process may run on (affinity aware). */
    availableParallelism(): number;
    /** Read a file, returning undefined if it does not exist. */
    readFile(path: string): string | undefined;
    env: Record<string, string | undefined>;
}

export const defaultNodeSystemInfo: NodeSystemInfo = {
    totalMemoryBytes: () => os.totalmem(),
    constrainedMemoryBytes: () => (process as { constrainedMemory?: () => number | undefined }).constrainedMemory?.(),
    availableParallelism: () => (typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length),
    readFile: (path: string) => {
        try {
            return readFileSync(path, 'utf8');
        } catch {
            return undefined;
        }
    },
    env: process.env,
};

/** Fraction of the memory limit the router may plan for (the rest is left for the app and OS). */
export const NODE_USABLE_MEMORY_FRACTION = 0.7;

export class NodeCapabilitiesDetector extends AbstractCapabilitiesDetector {
    constructor(private readonly system: NodeSystemInfo = defaultNodeSystemInfo) {
        super();
    }

    /**
     * Memory available to this process in GB. Inside Docker/Kubernetes this is the cgroup limit,
     * not the host's RAM (os.totalmem() reports the host and would select models that get OOM-killed).
     * `ULTIMATE_AI_CONNECTOR_MEMORY_GB` overrides detection.
     */
    getMemoryGB(): number {
        const override = Number(this.system.env.ULTIMATE_AI_CONNECTOR_MEMORY_GB);
        if (Number.isFinite(override) && override > 0) return override;
        const total = this.system.totalMemoryBytes();
        const limit = this.system.constrainedMemoryBytes() ?? readCgroupMemoryLimit(this.system);
        const effective = limit && limit > 0 && limit < total ? limit : total;
        return effective / GiB;
    }

    /** CPUs available, honouring cgroup CPU quotas (`docker --cpus`). `ULTIMATE_AI_CONNECTOR_CPUS` overrides detection. */
    getLogicalCores(): number {
        const override = Number(this.system.env.ULTIMATE_AI_CONNECTOR_CPUS);
        if (Number.isFinite(override) && override >= 1) return Math.floor(override);
        const parallelism = Math.max(1, this.system.availableParallelism());
        const quota = readCgroupCpuQuota(this.system);
        return quota ? Math.max(1, Math.min(parallelism, Math.ceil(quota))) : parallelism;
    }

    async getProfile(): Promise<DeviceProfile> {
        const memoryGB = this.getMemoryGB();
        const hasWebGPU = await this.canRunWebGPU();
        return {
            memoryGB,
            usableMemoryGB: memoryGB * NODE_USABLE_MEMORY_FRACTION,
            logicalCores: this.getLogicalCores(),
            capabilities: {
                hasWebGPU,
                hasWasmSIMD: true, // Node 16+ enables WebAssembly SIMD by default
                hasSharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
            },
            ramBandwidthGBs: PerformanceEstimator.estimateRamBandwidth(memoryGB),
        };
    }

    async canRunWebGPU(): Promise<boolean> {
        const nav = (globalThis as { navigator?: { gpu?: { requestAdapter(): Promise<unknown> } } }).navigator;
        if (!nav?.gpu) return false;
        try {
            return (await nav.gpu.requestAdapter()) !== null;
        } catch {
            return false;
        }
    }

    getRecommendedThreadCount(): number {
        return Math.max(1, this.getLogicalCores() - 1);
    }

    async hasSufficientMemory(requiredGB: number): Promise<boolean> {
        return this.getMemoryGB() >= requiredGB;
    }
}

/** cgroup v2 (`memory.max`) or v1 (`memory.limit_in_bytes`) limit in bytes, for runtimes without constrainedMemory(). */
export function readCgroupMemoryLimit(system: Pick<NodeSystemInfo, 'readFile'>): number | undefined {
    const v2 = system.readFile('/sys/fs/cgroup/memory.max')?.trim();
    if (v2 && v2 !== 'max') return toPositive(Number(v2));
    const v1 = system.readFile('/sys/fs/cgroup/memory/memory.limit_in_bytes')?.trim();
    // v1 reports ~9.2e18 (page-aligned INT64_MAX) when unlimited.
    if (v1) {
        const value = Number(v1);
        return value > 0 && value < 2 ** 60 ? value : undefined;
    }
    return undefined;
}

/** CPU quota in cores from cgroup v2 (`cpu.max`) or v1 (`cpu.cfs_quota_us` / `cpu.cfs_period_us`). */
export function readCgroupCpuQuota(system: Pick<NodeSystemInfo, 'readFile'>): number | undefined {
    const v2 = system.readFile('/sys/fs/cgroup/cpu.max')?.trim();
    if (v2) {
        const [quota, period] = v2.split(/\s+/);
        if (quota !== 'max') return ratio(Number(quota), Number(period));
        return undefined;
    }
    const quota = Number(system.readFile('/sys/fs/cgroup/cpu/cpu.cfs_quota_us')?.trim());
    const period = Number(system.readFile('/sys/fs/cgroup/cpu/cpu.cfs_period_us')?.trim());
    return quota > 0 ? ratio(quota, period) : undefined;
}

function ratio(quota: number, period: number): number | undefined {
    return quota > 0 && period > 0 ? quota / period : undefined;
}

function toPositive(value: number): number | undefined {
    return Number.isFinite(value) && value > 0 ? value : undefined;
}
