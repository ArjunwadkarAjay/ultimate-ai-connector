/// <reference lib="webworker" />
// Runs the model off the main thread so the page stays responsive while upscaling.
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';

type Request =
    | { type: 'plan'; model?: string }
    | { type: 'upscale'; model?: string; image: { data: Uint8ClampedArray; width: number; height: number } };

const post = (message: unknown, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(message, transfer);

// One engine runs every task. The app keeps one per model choice ("Auto" lets the engine pick for this device).
let ai: UltimateAIConnector | null = null;
let aiModel: string | undefined;

async function engineFor(model: string | undefined): Promise<UltimateAIConnector> {
    if (!ai || aiModel !== model) {
        await ai?.dispose();
        ai = new UltimateAIConnector({
            logger: false,
            tasks: { 'image-upscale': { model } },
            onProgress: info => post({ type: 'progress', stage: 'download', progress: info.progress, text: info.text }),
        });
        aiModel = model;
    }
    return ai;
}

self.onmessage = async (event: MessageEvent<Request>) => {
    const request = event.data;
    try {
        const engine = await engineFor(request.model || undefined);
        if (request.type === 'plan') {
            // Which model, device and download size, without downloading anything.
            post({ type: 'plan', config: await engine.prepare('image-upscale', { dryRun: true }) });
            return;
        }
        const started = performance.now();
        const result = await engine.upscale(request.image, {
            maxInputPixels: Number.POSITIVE_INFINITY, // the page already sized the input for this device
            onProgress: (done, total) => post({ type: 'progress', stage: 'tiles', progress: done / total, text: `Upscaling tile ${done} of ${total}…` }),
        });
        post(
            { type: 'done', result: { data: result.data, width: result.width, height: result.height, scale: result.scale }, ms: performance.now() - started, config: engine.getTaskConfig('image-upscale') },
            [result.data.buffer],
        );
    } catch (error) {
        post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
};
