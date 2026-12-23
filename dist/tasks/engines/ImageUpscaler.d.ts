import { PipelineTaskEngine, TaskEngineOptions } from '../TaskEngine.js';
import { ImageInput } from '../images.js';
export interface UpscaleOptions {
    /**
     * Input tile size in pixels. Large images are processed in overlapping tiles so memory stays
     * bounded (super-resolution memory grows with the pixel count). Default 192.
     */
    tileSize?: number;
    /** Overlap between tiles in input pixels, hiding seams at tile borders. Default 16. */
    overlap?: number;
    /** Refuse inputs above this many pixels (default 4 megapixels). */
    maxInputPixels?: number;
    onProgress?: (done: number, total: number) => void;
}
export interface UpscaledImage {
    width: number;
    height: number;
    scale: number;
    /** RGB pixels. */
    data: Uint8ClampedArray;
    /** PNG (or the given type) for download or <img src>. */
    toBlob(type?: string, quality?: number): Promise<Blob>;
}
/** Image → higher resolution (×2 or ×4 super-resolution with Swin2SR). */
export declare class ImageUpscaler extends PipelineTaskEngine<'image-upscale'> {
    constructor(options?: TaskEngineOptions);
    /** Scale factor of the selected model (2 or 4). */
    get scale(): number;
    upscale(image: ImageInput, options?: UpscaleOptions): Promise<UpscaledImage>;
}
export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}
/** A tile: the region sent to the model (with overlap) and the part of it kept in the output. */
export interface TilePlan {
    input: Rect;
    /** Region of the source image this tile is responsible for (no overlap). */
    keep: Rect;
}
/** Cover the image with tiles; each keeps its own region and borrows `overlap` pixels around it. */
export declare function planTiles(width: number, height: number, tileSize: number, overlap: number): TilePlan[];
export declare function cropRgb(data: Uint8ClampedArray | Uint8Array, width: number, rect: Rect): Uint8ClampedArray;
/** Copy the kept part of an upscaled tile into the output image. */
export declare function pasteRgb(output: Uint8ClampedArray, outWidth: number, tileData: Uint8ClampedArray | Uint8Array, tileWidth: number, tile: TilePlan, scale: number): void;
