import '../../shared/style.css';
import { toSamples } from '@ultimate-ai-connector/sdk';
import { Segment, toSrt, toTimestampedText } from './subtitles';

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

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let recorder: MediaRecorder | null = null;
let busy = false;

function setStatus(text: string, kind: '' | 'error' | 'ok' = '') {
    status.textContent = text;
    status.className = kind || 'muted';
}

function setBusy(value: boolean) {
    busy = value;
    recordButton.disabled = value && !recorder;
    fileInput.disabled = value;
}

worker.onmessage = (event: MessageEvent) => {
    const message = event.data;
    if (message.type === 'plan') {
        const c = message.config;
        plan.textContent = `This device: ${c.model.name} on ${c.device === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)'} · ~${c.downloadMB} MB one-time download · ${c.model.languages === 'en' ? 'English only' : 'multilingual'}`;
    } else if (message.type === 'progress') {
        progress.hidden = false;
        progress.value = message.progress;
        setStatus(message.text);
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
        progress.hidden = true;
        const speed = durationSeconds / (message.ms / 1000);
        setStatus(`Transcribed ${durationSeconds.toFixed(1)} s of audio in ${(message.ms / 1000).toFixed(1)} s (${speed.toFixed(1)}× real time).`, 'ok');
        setBusy(false);
    } else if (message.type === 'error') {
        progress.hidden = true;
        setStatus(message.message, 'error');
        setBusy(false);
    }
};

async function transcribe(audio: Blob) {
    setBusy(true);
    setStatus('Decoding audio…');
    try {
        // Decode and resample to 16 kHz mono here: Web Audio decoding is not available in workers.
        const samples = await toSamples(audio, 16000);
        if (samples.length < 1600) throw new Error('The recording is too short.');
        setStatus('Transcribing…');
        worker.postMessage(
            { type: 'transcribe', model: modelSelect.value || undefined, samples, language: languageSelect.value || undefined, translate: translate.checked },
            [samples.buffer],
        );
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
            recordButton.textContent = '● Record';
            void transcribe(new Blob(chunks, { type }));
        };
        recorder.start();
        recordButton.textContent = '■ Stop';
        setStatus('Recording… press Stop when you are done.');
    } catch (error) {
        setStatus(`Microphone unavailable: ${error instanceof Error ? error.message : error}`, 'error');
    }
});
fileInput.addEventListener('change', () => fileInput.files?.[0] && !busy && void transcribe(fileInput.files[0]));
copy.addEventListener('click', () => navigator.clipboard.writeText(transcript.value).then(() => setStatus('Copied.', 'ok')));
modelSelect.addEventListener('change', () => worker.postMessage({ type: 'plan', model: modelSelect.value || undefined }));
worker.postMessage({ type: 'plan' });
