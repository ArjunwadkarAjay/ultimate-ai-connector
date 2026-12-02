import { describe, expect, it } from 'vitest';
import { fitWithin, formatSize, maxInputPixels, rgbToRgba } from './pixels';

describe('image upscaler helpers', () => {
    it('converts RGB to opaque RGBA', () => {
        expect(Array.from(rgbToRgba(new Uint8ClampedArray([1, 2, 3, 4, 5, 6]), 2, 1))).toEqual([1, 2, 3, 255, 4, 5, 6, 255]);
    });

    it('fits large images within a pixel budget, keeping the aspect ratio', () => {
        expect(fitWithin(100, 50, 10_000)).toEqual({ width: 100, height: 50, scaled: false });
        const fitted = fitWithin(4000, 3000, 1_000_000);
        expect(fitted.scaled).toBe(true);
        expect(fitted.width * fitted.height).toBeLessThanOrEqual(1_000_000);
        expect(fitted.width / fitted.height).toBeCloseTo(4 / 3, 2);
        expect(fitWithin(10_000, 1, 1)).toEqual({ width: 1, height: 1, scaled: true });
    });

    it('gives slower devices and bigger scale factors a smaller input budget', () => {
        expect(maxInputPixels('webgpu', 2)).toBe(2_000_000);
        expect(maxInputPixels('wasm', 2)).toBe(700_000);
        expect(maxInputPixels('wasm', 4)).toBe(175_000);
    });

    it('formats sizes', () => {
        expect(formatSize(1920, 1080)).toBe('1920×1080 (2.1 MP)');
    });
});
