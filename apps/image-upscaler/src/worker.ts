/// <reference lib="webworker" />
// Runs the model off the main thread so the page stays responsive while upscaling.
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import { workerConsent } from '../../shared/consent';

type Request =
    | { type: 'plan'; model?: string; cpu?: boolean }
    | { type: 'consent-answer'; id: number; allowed: boolean }
    | { type: 'upscale'; model?: string; cpu?: boolean; image: { data: Uint8ClampedArray; width: number; height: number }; askDownloads?: boolean };

const post = (message: unknown, transfer: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(message, transfer);
// Downloads are automatic unless the user turned on \"Ask before downloading models\"; then the page asks.
const consent = workerConsent(message => post(message));

// One engine runs every task. The app keeps one per model choice ("Auto" lets the engine pick for this device).
let ai: UltimateAIConnector | null = null;
let aiKey: string | undefined;

/** `cpu` after a GPU failure: the page started this worker again and asks for the CPU (WASM). */
async function engineFor(model: string | undefined, cpu = false): Promise<UltimateAIConnector> {
    const key = `${model ?? 'auto'}:${cpu}`;
    if (!ai || aiKey !== key) {
        await ai?.dispose();
        ai = new UltimateAIConnector({
            logger: false,
            onDownloadRequest: consent.onDownloadRequest,
            tasks: { 'image-upscale': { model, ...(cpu ? { device: 'wasm' as const } : {}) } },
            onProgress: info => post({ type: 'progress', stage: 'download', progress: info.progress, text: info.text }),
        });
        aiKey = key;
    }
    return ai;
}

self.onmessage = async (event: MessageEvent<Request>) => {
    const request = event.data;
    if (request.type === 'consent-answer') {
        consent.answer(request);
        return;
    }
    try {
        const engine = await engineFor(request.model || undefined, request.cpu);
        if (request.type === 'plan') {
            // Which model, device and download size, without downloading anything.
            post({ type: 'plan', config: await engine.prepare('image-upscale', { dryRun: true }) });
            return;
        }
        engine.setDownloadPolicy(request.askDownloads ? 'ask' : 'auto');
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
        post({ type: 'error', declined: (error as { code?: string })?.code === 'download-declined', message: error instanceof Error ? error.message : String(error) });
    }
};
