/** Pure helpers (unit-tested): pixel format conversion and sizing. */

/** RGB (3 bytes/pixel, as models output) → RGBA (canvas ImageData). */
export function rgbToRgba(rgb: Uint8ClampedArray | Uint8Array, width: number, height: number): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += 3) {
        rgba[i * 4] = rgb[j];
        rgba[i * 4 + 1] = rgb[j + 1];
        rgba[i * 4 + 2] = rgb[j + 2];
        rgba[i * 4 + 3] = 255;
    }
    return rgba;
}

/** Largest size with the same aspect ratio that fits within `maxPixels` (never enlarges). */
export function fitWithin(width: number, height: number, maxPixels: number): { width: number; height: number; scaled: boolean } {
    if (width * height <= maxPixels) return { width, height, scaled: false };
    const factor = Math.sqrt(maxPixels / (width * height));
    let w = Math.max(1, Math.floor(width * factor));
    let h = Math.max(1, Math.floor(height * factor));
    // Extreme aspect ratios: clamping one side to 1px can push the other past the budget.
    if (w * h > maxPixels) {
        if (w >= h) w = Math.max(1, Math.floor(maxPixels / h));
        else h = Math.max(1, Math.floor(maxPixels / w));
    }
    return { width: w, height: h, scaled: true };
}

/**
 * Input size limit per device: super-resolution cost grows with pixels, and the output is
 * scale² larger, so slower devices get a smaller input (applied before upscaling).
 */
export function maxInputPixels(device: string, scale: number): number {
    const base = device === 'webgpu' ? 2_000_000 : 700_000;
    return Math.round(base / Math.max(1, (scale / 2) ** 2));
}

export function formatSize(width: number, height: number): string {
    return `${width}×${height} (${((width * height) / 1e6).toFixed(1)} MP)`;
}
