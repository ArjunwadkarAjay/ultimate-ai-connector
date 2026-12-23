import type { TransformersModule } from './runtime.js';
/**
 * Accepted image inputs: a URL or file path (Node), a Blob/File, a canvas, an <img>, ImageData,
 * or a transformers.js RawImage.
 */
export type ImageInput = string | URL | Blob | ImageDataLike | object;
export interface ImageDataLike {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}
/** Convert any supported input into a transformers.js RawImage. */
export declare function toRawImage(t: TransformersModule, input: ImageInput): Promise<any>;
