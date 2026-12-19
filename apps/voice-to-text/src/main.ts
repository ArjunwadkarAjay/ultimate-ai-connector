import '../../shared/style.css';
import { toSamples } from '@ultimate-ai-connector/sdk';
import { Segment, toSrt, toTimestampedText } from './subtitles';
import { initPrefs } from '../../shared/prefs';
import { answerConsent, mountAskToggle } from '../../shared/consent';
import { dict } from './i18n';

const { t, onLanguage } = initPrefs(dict);
// Models download automatically; this switch (off by default) makes the app ask first.
const askDownloads = mountAskToggle('ask-downloads');

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const recordButton = $<HTMLButtonElement>('record');
const fileInput = $<HTMLInputElement>('file');
const modelSelect = $<HTMLSelectElement>('model');
const languageSelect = $<HTMLSelectElement>('language');
const translate = $<HTMLInputElement>('translate');
const plan = $<HTMLParagraphElement>('plan');
const progress = $<HTMLProgressElement>('progress');
const status = $<HTMLParagraphElement>('status');
const transcript = $<HTMLTextAreaElement>('transcript');
const copy = $<HTMLButtonElement>('copy');
const txt = $<HTMLAnchorElement>('txt');
const srt = $<HTMLAnchorElement>('srt');
const timer = $<HTMLSpanElement>('timer');
const stats = $<HTMLDivElement>('stats');
let tick: ReturnType<typeof setInterval> | undefined;

/** The worker runs the model. After a GPU failure it is started again: a fresh worker has a fresh AI runtime. */
let worker: Worker = createWorker();
/** Set after a GPU failure: the next run uses the CPU (WASM). */
let cpuOnly = false;
/** The last request, to run once more on the CPU after a GPU failure. */
let lastRequest: { samples: Float32Array; model?: string; language?: string; translate: boolean } | null = null;
let retried = false;

function createWorker(): Worker {
    const next = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    next.onmessage = onWorkerMessage;
    return next;
}

/** WebGPU failed under the model (phones, half-working GPU stacks). */
const isGpuFailure = (text: string) => /webgpu|ortrun|gpubuffer|gpudevice|mapasync|device (was |is )?lost|deferred dispatch/i.test(text);
let recorder: MediaRecorder | null = null;
let busy = false;
let planConfig: any = null;
let lastDone: { words: number; seconds: number; segments: number; took: number } | null = null;

function renderPlan() {
    plan.classList.toggle('loading', !planConfig);
    if (!planConfig) return void (plan.textContent = t('checking'));
    const c = planConfig;
    plan.textContent = t('plan', { model: c.model.name, device: t(c.device === 'webgpu' ? 'gpu' : 'cpu'), mb: c.downloadMB, langs: t(c.model.languages === 'en' ? 'englishOnly' : 'multilingual') });
}
function renderStats() {
    if (!lastDone) return;
    stats.innerHTML = [t('words', { n: lastDone.words }), t('audioSecs', { n: lastDone.seconds.toFixed(1) }), t('segments', { n: lastDone.segments })].map(x => `<span class="stat">${x}</span>`).join('');
    stats.hidden = false;
}
const recordLabel = () => t(recorder ? 'stop' : 'record');
onLanguage(() => { renderPlan(); renderStats(); recordButton.textContent = recordLabel(); });

/** 'busy' shows a spinner before the text while work is running. */
function setStatus(text: string, kind: '' | 'error' | 'ok' | 'busy' = '') {
    status.textContent = text;
    status.className = kind === 'busy' ? 'muted loading' : kind || 'muted';
}

function setBusy(value: boolean) {
    busy = value;
    recordButton.disabled = value && !recorder;
    fileInput.disabled = value;
}

function onWorkerMessage(event: MessageEvent) {
    const message = event.data;
    if (answerConsent(worker, t, message)) return;
    if (message.type === 'plan') {
        const c = message.config;
        planConfig = c;
        renderPlan();
    } else if (message.type === 'progress') {
        progress.hidden = false;
        progress.value = message.progress;
        setStatus(message.text, 'busy');
    } else if (message.type === 'done') {
        const { text, chunks, durationSeconds } = message.result;
        const segments: Segment[] = chunks ?? [{ text, timestamp: [0, durationSeconds] }];
        transcript.value = chunks?.length ? toTimestampedText(segments) : text;
        const plain = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
        const subtitles = URL.createObjectURL(new Blob([toSrt(segments, durationSeconds)], { type: 'application/x-subrip' }));
        txt.href = plain;
        srt.href = subtitles;
        txt.hidden = srt.hidden = false;
        copy.disabled = false;
        lastDone = { words: text.trim() ? text.trim().split(/\s+/).length : 0, seconds: durationSeconds, segments: segments.length, took: message.ms };
        renderStats();
        progress.hidden = true;
        const speed = durationSeconds / (message.ms / 1000);
        setStatus(t('transcribed', { secs: durationSeconds.toFixed(1), took: (message.ms / 1000).toFixed(1), speed: speed.toFixed(1) }), 'ok');
        setBusy(false);
    } else if (message.type === 'error') {
        if (!message.declined && !retried && !cpuOnly && lastRequest && isGpuFailure(message.message)) {
            // The GPU failed: start a fresh worker (a fresh AI runtime) and run once more on the CPU.
            console.warn(`GPU failed, retrying on the CPU: ${message.message}`);
            retried = true;
            cpuOnly = true;
            worker.terminate();
            worker = createWorker();
            worker.postMessage({ type: 'plan', model: lastRequest.model, cpu: true });
            setStatus(t('transcribing'), 'busy');
            worker.postMessage({ type: 'transcribe', ...lastRequest, cpu: true, askDownloads: askDownloads() });
            return;
        }
        progress.hidden = true;
        setStatus(message.declined ? t('declined') : message.message, message.declined ? '' : 'error');
        setBusy(false);
    }
}

async function transcribe(audio: Blob) {
    setBusy(true);
    setStatus(t('decoding'), 'busy');
    try {
        // Decode and resample to 16 kHz mono here: Web Audio decoding is not available in workers.
        const samples = await toSamples(audio, 16000);
        if (samples.length < 1600) throw new Error(t('tooShort'));
        setStatus(t('transcribing'), 'busy');
        const request = { model: modelSelect.value || undefined, language: languageSelect.value || undefined, translate: translate.checked };
        // Keep a copy for one CPU retry after a GPU failure (the original is handed to the worker).
        lastRequest = cpuOnly ? null : { ...request, samples: samples.slice() };
        retried = false;
        worker.postMessage({ type: 'transcribe', ...request, samples, cpu: cpuOnly, askDownloads: askDownloads() }, [samples.buffer]);
    } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error), 'error');
        setBusy(false);
    }
}

recordButton.addEventListener('click', async () => {
    if (recorder) return recorder.stop();
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const chunks: Blob[] = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = e => chunks.push(e.data);
        recorder.onstop = () => {
            stream.getTracks().forEach(track => track.stop());
            const type = recorder?.mimeType;
            recorder = null;
            recordButton.textContent = t('record');
            recordButton.classList.remove('recording');
            clearInterval(tick);
            timer.hidden = true;
            void transcribe(new Blob(chunks, { type }));
        };
        recorder.start();
        recordButton.textContent = t('stop');
        recordButton.classList.add('recording');
        const started = Date.now();
        timer.hidden = false;
        tick = setInterval(() => { const t = Math.floor((Date.now() - started) / 1000); timer.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }, 250);
        setStatus(t('recording'));
    } catch (error) {
        setStatus(t('micError', { error: error instanceof Error ? error.message : String(error) }), 'error');
    }
});
fileInput.addEventListener('change', () => fileInput.files?.[0] && !busy && void transcribe(fileInput.files[0]));
copy.addEventListener('click', () => navigator.clipboard.writeText(transcript.value).then(() => setStatus(t('copied'), 'ok')));
modelSelect.addEventListener('change', () => worker.postMessage({ type: 'plan', model: modelSelect.value || undefined, cpu: cpuOnly }));
worker.postMessage({ type: 'plan' });
