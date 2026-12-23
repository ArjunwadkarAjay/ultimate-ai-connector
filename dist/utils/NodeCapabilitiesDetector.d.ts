import { AbstractCapabilitiesDetector, DeviceProfile } from '@ultimate-ai-connector/core';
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
export declare const defaultNodeSystemInfo: NodeSystemInfo;
/** Fraction of the memory limit the router may plan for (the rest is left for the app and OS). */
export declare const NODE_USABLE_MEMORY_FRACTION = 0.7;
export declare class NodeCapabilitiesDetector extends AbstractCapabilitiesDetector {
    private readonly system;
    constructor(system?: NodeSystemInfo);
    /**
     * Memory available to this process in GB. Inside Docker/Kubernetes this is the cgroup limit,
     * not the host's RAM (os.totalmem() reports the host and would select models that get OOM-killed).
     * `ULTIMATE_AI_CONNECTOR_MEMORY_GB` overrides detection.
     */
    getMemoryGB(): number;
    /** CPUs available, honouring cgroup CPU quotas (`docker --cpus`). `ULTIMATE_AI_CONNECTOR_CPUS` overrides detection. */
    getLogicalCores(): number;
    getProfile(): Promise<DeviceProfile>;
    canRunWebGPU(): Promise<boolean>;
    getRecommendedThreadCount(): number;
    hasSufficientMemory(requiredGB: number): Promise<boolean>;
}
/** cgroup v2 (`memory.max`) or v1 (`memory.limit_in_bytes`) limit in bytes, for runtimes without constrainedMemory(). */
export declare function readCgroupMemoryLimit(system: Pick<NodeSystemInfo, 'readFile'>): number | undefined;
/** CPU quota in cores from cgroup v2 (`cpu.max`) or v1 (`cpu.cfs_quota_us` / `cpu.cfs_period_us`). */
export declare function readCgroupCpuQuota(system: Pick<NodeSystemInfo, 'readFile'>): number | undefined;
