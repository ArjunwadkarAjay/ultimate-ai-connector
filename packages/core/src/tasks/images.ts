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
export async function toRawImage(t: TransformersModule, input: ImageInput): Promise<any> {
    const RawImage = t.RawImage;
    if (input instanceof RawImage) return input;
    if (isImageData(input)) return new RawImage(input.data, input.width, input.height, 4);
    const g = globalThis as any;
    if (g.HTMLImageElement && input instanceof g.HTMLImageElement) {
        const element = input as any;
        if (!element.complete) await new Promise((resolve, reject) => { element.onload = resolve; element.onerror = reject; });
        const canvas = new g.OffscreenCanvas(element.naturalWidth, element.naturalHeight);
        canvas.getContext('2d').drawImage(element, 0, 0);
        return RawImage.fromCanvas(canvas);
    }
    if ((g.HTMLCanvasElement && input instanceof g.HTMLCanvasElement) || (g.OffscreenCanvas && input instanceof g.OffscreenCanvas)) {
        return RawImage.fromCanvas(input);
    }
    return RawImage.read(input instanceof URL ? input.toString() : input);
}

function isImageData(input: unknown): input is ImageDataLike {
    return typeof input === 'object' && input !== null && (input as ImageDataLike).data instanceof Uint8ClampedArray &&
        typeof (input as ImageDataLike).width === 'number' && typeof (input as ImageDataLike).height === 'number';
}
