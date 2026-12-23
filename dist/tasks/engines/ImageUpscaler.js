import { PipelineTaskEngine } from '../TaskEngine.js';
import { toRawImage } from '../images.js';
/** Image → higher resolution (×2 or ×4 super-resolution with Swin2SR). */
export class ImageUpscaler extends PipelineTaskEngine {
    constructor(options = {}) {
        super('image-upscale', options);
    }
    /** Scale factor of the selected model (2 or 4). */
    get scale() {
        return Number(this.requireSelection().model.defaults?.scale ?? 2);
    }
    async upscale(image, options = {}) {
        this.requireReady();
        const t = this.transformers;
        const source = (await toRawImage(t, image)).rgb();
        const maxPixels = options.maxInputPixels ?? 4_000_000;
        if (source.width * source.height > maxPixels) {
            throw new Error(`Image is ${source.width}×${source.height}; the limit is ${maxPixels} pixels (pass maxInputPixels to raise it)`);
        }
        const tiles = planTiles(source.width, source.height, options.tileSize ?? 192, options.overlap ?? 16);
        let scale = 0;
        let output;
        let outWidth = 0;
        for (let i = 0; i < tiles.length; i++) {
            const tile = tiles[i];
            const input = new t.RawImage(cropRgb(source.data, source.width, tile.input), tile.input.width, tile.input.height, 3);
            const result = await this.runPipe(input);
            const upscaled = (Array.isArray(result) ? result[0] : result).rgb();
            if (!output) {
                scale = Math.round(upscaled.width / tile.input.width);
                outWidth = source.width * scale;
                output = new Uint8ClampedArray(outWidth * source.height * scale * 3);
            }
            pasteRgb(output, outWidth, upscaled.data, upscaled.width, tile, scale);
            options.onProgress?.(i + 1, tiles.length);
        }
        const width = outWidth;
        const height = source.height * scale;
        const data = output;
        return {
            width,
            height,
            scale,
            data,
            toBlob: (type = 'image/png', quality) => new t.RawImage(data, width, height, 3).toBlob(type, quality),
        };
    }
}
/** Cover the image with tiles; each keeps its own region and borrows `overlap` pixels around it. */
export function planTiles(width, height, tileSize, overlap) {
    if (tileSize <= 2 * overlap)
        throw new Error('tileSize must be larger than twice the overlap');
    const step = tileSize - 2 * overlap;
    const plans = [];
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            const keep = { x, y, width: Math.min(step, width - x), height: Math.min(step, height - y) };
            const x0 = Math.max(0, x - overlap);
            const y0 = Math.max(0, y - overlap);
            const x1 = Math.min(width, x + keep.width + overlap);
            const y1 = Math.min(height, y + keep.height + overlap);
            plans.push({ input: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, keep });
        }
    }
    return plans;
}
export function cropRgb(data, width, rect) {
    const out = new Uint8ClampedArray(rect.width * rect.height * 3);
    for (let row = 0; row < rect.height; row++) {
        const from = ((rect.y + row) * width + rect.x) * 3;
        out.set(data.subarray(from, from + rect.width * 3), row * rect.width * 3);
    }
    return out;
}
/** Copy the kept part of an upscaled tile into the output image. */
export function pasteRgb(output, outWidth, tileData, tileWidth, tile, scale) {
    const offsetX = (tile.keep.x - tile.input.x) * scale;
    const offsetY = (tile.keep.y - tile.input.y) * scale;
    const rowPixels = tile.keep.width * scale;
    for (let row = 0; row < tile.keep.height * scale; row++) {
        const from = ((offsetY + row) * tileWidth + offsetX) * 3;
        const to = ((tile.keep.y * scale + row) * outWidth + tile.keep.x * scale) * 3;
        output.set(tileData.subarray(from, from + rowPixels * 3), to);
    }
}
//# sourceMappingURL=ImageUpscaler.js.map