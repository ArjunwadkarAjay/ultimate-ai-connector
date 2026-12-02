import { describe, expect, it } from 'vitest';
import { GPU_DATABASE, isSoftwareRenderer, lookupGpu } from '../../src/utils/GpuDatabase.js';

describe('GpuDatabase', () => {
    it.each([
        ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti (0x2489) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'rtx 3060 ti', 448, 8],
        ['NVIDIA GeForce RTX 3060', 'rtx 3060', 360, 12],
        ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)', 'm2 max', 400, undefined],
        ['Apple M2', 'm2', 100, undefined],
        ['AMD Radeon RX 7900 XTX', 'rx 7900 xtx', 960, 24],
        ['AMD Radeon 780M Graphics', 'radeon 780m', 90, undefined],
        ['Intel(R) Arc(TM) A770 Graphics', 'arc a770', 560, 16],
        ['Intel(R) Arc(TM) Graphics', 'arc graphics', 90, undefined],
        ['Intel(R) Iris(R) Xe Graphics', 'intel iris xe', 60, undefined],
        ['Adreno (TM) 750', 'adreno 750', 77, undefined],
        ['Mali-G715', 'mali', 30, undefined],
    ])('%s → %s', (description, key, bandwidth, vram) => {
        const spec = lookupGpu(description)!;
        expect(spec.key).toBe(key);
        expect(spec.bandwidthGBs).toBe(bandwidth);
        expect(spec.vramGB).toBe(vram);
    });

    it('scales laptop variants of discrete GPUs', () => {
        expect(lookupGpu('NVIDIA GeForce RTX 4060 Laptop GPU')).toMatchObject({ key: 'rtx 4060', laptop: true, bandwidthGBs: Math.round(272 * 0.8) });
        expect(lookupGpu('Apple M3 Max')).toMatchObject({ laptop: false, integrated: true });
    });

    it('does not match inside unrelated words', () => {
        expect(lookupGpu('Some sm2 thing')).toBeUndefined();
        expect(lookupGpu(undefined)).toBeUndefined();
        expect(lookupGpu('')).toBeUndefined();
    });

    it('recognises software renderers', () => {
        for (const name of ['SwiftShader Device (Subzero)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver', 'WARP']) {
            expect(isSoftwareRenderer(name)).toBe(true);
        }
        expect(isSoftwareRenderer('NVIDIA GeForce RTX 4090')).toBe(false);
        expect(isSoftwareRenderer(undefined)).toBe(false);
    });

    it('has sane values', () => {
        for (const [key, spec] of Object.entries(GPU_DATABASE)) {
            expect(spec.bandwidthGBs, key).toBeGreaterThan(0);
            if (!spec.integrated) expect(spec.vramGB, key).toBeGreaterThan(0);
        }
    });
});
