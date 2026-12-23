/**
 * Known GPUs: memory bandwidth (GB/s), dedicated VRAM (GB) and whether the GPU is integrated
 * (shares system RAM). Matched against WebGPU adapter info or the WebGL unmasked renderer string,
 * e.g. "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x2504) Direct3D11 vs_5_0 ps_5_0, D3D11)".
 *
 * Numbers are vendor specs for the desktop part; laptop variants are scaled down. They are used
 * for tier selection and rough tokens/sec estimates, not for benchmarking.
 */
export interface GpuSpec {
    bandwidthGBs: number;
    vramGB?: number;
    integrated?: boolean;
}
export declare const GPU_DATABASE: Record<string, GpuSpec>;
/** Look up a GPU by any descriptive string (adapter description, WebGL renderer, …). */
export declare function lookupGpu(description?: string): (GpuSpec & {
    key: string;
    laptop: boolean;
}) | undefined;
export declare function isSoftwareRenderer(description?: string): boolean;
