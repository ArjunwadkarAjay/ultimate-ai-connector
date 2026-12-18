/// <reference lib="webworker" />
// Speech recognition off the main thread, so recording and the page stay responsive.
import { UltimateAIConnector } from '@ultimate-ai-connector/sdk';
import { workerConsent } from '../../shared/consent';

type Request =
    | { type: 'plan'; model?: string; cpu?: boolean }
    | { type: 'consent-answer'; id: number; allowed: boolean }
    | { type: 'transcribe'; model?: string; cpu?: boolean; samples: Float32Array; language?: string; translate?: boolean; askDownloads?: boolean };

const post = (message: unknown) => (self as DedicatedWorkerGlobalScope).postMessage(message);
// Downloads are automatic unless the user turned on \"Ask before downloading models\"; then the page asks.
const consent = workerConsent(message => post(message));

// One engine runs every task; this app only uses speech-to-text, so no text model is ever downloaded.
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
            tasks: { 'speech-to-text': { model, ...(cpu ? { device: 'wasm' as const } : {}) } },
            onProgress: info => post({ type: 'progress', progress: info.progress, text: info.text }),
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
            post({ type: 'plan', config: await engine.prepare('speech-to-text', { dryRun: true }) });
            return;
        }
        engine.setDownloadPolicy(request.askDownloads ? 'ask' : 'auto');
        const started = performance.now();
        const result = await engine.transcribe(request.samples, { language: request.language || undefined, translate: request.translate, timestamps: true });
        post({ type: 'done', result, ms: performance.now() - started, config: engine.getTaskConfig('speech-to-text') });
    } catch (error) {
        post({ type: 'error', declined: (error as { code?: string })?.code === 'download-declined', message: error instanceof Error ? error.message : String(error) });
    }
};
