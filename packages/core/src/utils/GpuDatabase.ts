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

const D = (bandwidthGBs: number, vramGB: number): GpuSpec => ({ bandwidthGBs, vramGB });
const I = (bandwidthGBs: number): GpuSpec => ({ bandwidthGBs, integrated: true });

export const GPU_DATABASE: Record<string, GpuSpec> = {
    // NVIDIA desktop
    'rtx 5090': D(1792, 32), 'rtx 5080': D(960, 16), 'rtx 5070 ti': D(896, 16), 'rtx 5070': D(672, 12),
    'rtx 5060 ti': D(448, 16), 'rtx 5060': D(448, 8),
    'rtx 4090': D(1008, 24), 'rtx 4080': D(717, 16), 'rtx 4070 ti': D(504, 12), 'rtx 4070': D(504, 12),
    'rtx 4060 ti': D(288, 8), 'rtx 4060': D(272, 8),
    'rtx 3090': D(936, 24), 'rtx 3080': D(760, 10), 'rtx 3070': D(448, 8), 'rtx 3060 ti': D(448, 8), 'rtx 3060': D(360, 12),
    'rtx 3050': D(224, 8), 'rtx 2080': D(448, 8), 'rtx 2070': D(448, 8), 'rtx 2060': D(336, 6),
    'gtx 1660': D(192, 6), 'gtx 1080': D(320, 8), 'gtx 1070': D(256, 8), 'gtx 1060': D(192, 6), 'gtx 1050': D(112, 4),
    // AMD discrete
    'rx 7900 xtx': D(960, 24), 'rx 7900 xt': D(800, 20), 'rx 7800 xt': D(624, 16), 'rx 7700 xt': D(432, 12), 'rx 7600': D(288, 8),
    'rx 6900 xt': D(512, 16), 'rx 6800 xt': D(512, 16), 'rx 6700 xt': D(384, 12), 'rx 6600': D(224, 8),
    // AMD integrated
    'radeon 890m': I(120), 'radeon 780m': I(90), 'radeon 680m': I(80), 'radeon graphics': I(50), 'radeon vega': I(40),
    // Intel
    'arc b580': D(456, 12), 'arc a770': D(560, 16), 'arc a750': D(512, 8), 'arc a380': D(186, 6),
    'arc graphics': I(90), 'intel iris xe': I(60), 'iris xe': I(60), 'intel iris': I(50), 'intel uhd': I(35), 'intel hd': I(25),
    // Apple (unified memory)
    'm1': I(68), 'm1 pro': I(200), 'm1 max': I(400), 'm1 ultra': I(800),
    'm2': I(100), 'm2 pro': I(200), 'm2 max': I(400), 'm2 ultra': I(800),
    'm3': I(100), 'm3 pro': I(150), 'm3 max': I(400), 'm3 ultra': I(819),
    'm4': I(120), 'm4 pro': I(273), 'm4 max': I(546),
    'a18 pro': I(60), 'a18': I(60), 'a17 pro': I(51), 'a16': I(51), 'a15': I(34),
    // Mobile / ARM
    'adreno x1': I(135), 'adreno 830': I(85), 'adreno 750': I(77), 'adreno 740': I(64), 'adreno 730': I(51), 'adreno': I(30),
    'xclipse': I(50), 'immortalis': I(60), 'mali': I(30), 'powervr': I(20),
};

/** Software rasterisers: WebGPU "works" but runs on the CPU, far too slow for model inference. */
const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|lavapipe|microsoft basic render|\bwarp\b|software/i;

const KEYS_LONGEST_FIRST = Object.keys(GPU_DATABASE).sort((a, b) => b.length - a.length);
const PATTERNS = new Map(KEYS_LONGEST_FIRST.map(key => [key, new RegExp(`(^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ _-]?')}([^a-z0-9]|$)`, 'i')]));

/** Look up a GPU by any descriptive string (adapter description, WebGL renderer, …). */
export function lookupGpu(description?: string): (GpuSpec & { key: string; laptop: boolean }) | undefined {
    if (!description) return undefined;
    // Vendors decorate names: "Intel(R) Arc(TM) A770", "Adreno (TM) 750", "AMD Radeon™ 780M".
    const text = description.toLowerCase().replace(/\((?:r|tm|c)\)|[®™©]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const key of KEYS_LONGEST_FIRST) {
        if (PATTERNS.get(key)!.test(text)) {
            const laptop = /laptop|mobile|max-q|\bm\b/.test(text) && !GPU_DATABASE[key].integrated;
            const spec = GPU_DATABASE[key];
            return {
                key,
                laptop,
                bandwidthGBs: laptop ? Math.round(spec.bandwidthGBs * 0.8) : spec.bandwidthGBs,
                vramGB: spec.vramGB,
                integrated: spec.integrated,
            };
        }
    }
    return undefined;
}

export function isSoftwareRenderer(description?: string): boolean {
    return Boolean(description && SOFTWARE_RENDERERS.test(description));
}
