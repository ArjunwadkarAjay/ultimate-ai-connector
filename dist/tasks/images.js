/** Convert any supported input into a transformers.js RawImage. */
export async function toRawImage(t, input) {
    const RawImage = t.RawImage;
    if (input instanceof RawImage)
        return input;
    if (isImageData(input))
        return new RawImage(input.data, input.width, input.height, 4);
    const g = globalThis;
    if (g.HTMLImageElement && input instanceof g.HTMLImageElement) {
        const element = input;
        if (!element.complete)
            await new Promise((resolve, reject) => { element.onload = resolve; element.onerror = reject; });
        const canvas = new g.OffscreenCanvas(element.naturalWidth, element.naturalHeight);
        canvas.getContext('2d').drawImage(element, 0, 0);
        return RawImage.fromCanvas(canvas);
    }
    if ((g.HTMLCanvasElement && input instanceof g.HTMLCanvasElement) || (g.OffscreenCanvas && input instanceof g.OffscreenCanvas)) {
        return RawImage.fromCanvas(input);
    }
    return RawImage.read(input instanceof URL ? input.toString() : input);
}
function isImageData(input) {
    return typeof input === 'object' && input !== null && input.data instanceof Uint8ClampedArray &&
        typeof input.width === 'number' && typeof input.height === 'number';
}
//# sourceMappingURL=images.js.map