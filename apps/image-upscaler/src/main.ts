import '../../shared/style.css';
import './upscaler.css';
import { fitWithin, formatSize, maxInputPixels, rgbToRgba } from './pixels';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const drop = $<HTMLDivElement>('drop');
const fileInput = $<HTMLInputElement>('file');
const modelSelect = $<HTMLSelectElement>('model');
const runButton = $<HTMLButtonElement>('run');
const download = $<HTMLAnchorElement>('download');
const plan = $<HTMLParagraphElement>('plan');
const progress = $<HTMLProgressElement>('progress');
const status = $<HTMLParagraphElement>('status');
const compareCard = $<HTMLElement>('compare-card');
const before = $<HTMLImageElement>('before');
const after = $<HTMLImageElement>('after');
const beforeClip = $<HTMLDivElement>('before-clip');
const slider = $<HTMLInputElement>('slider');
const sizes = $<HTMLParagraphElement>('sizes');
const compare = $<HTMLDivElement>('compare');

/** The clipped original must be exactly as wide as the displayed result for the slider to line up. */
const alignBefore = () => { before.style.width = `${compare.clientWidth}px`; };
after.addEventListener('load', alignBefore);
window.addEventListener('resize', alignBefore);

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let source: ImageBitmap | null = null;
let sourceUrl = '';
let device = 'wasm';
let scale = 2;

function setStatus(text: string, kind: '' | 'error' | 'ok' = '') {
    status.textContent = text;
    status.className = kind || 'muted';
}

worker.onmessage = async (event: MessageEvent) => {
    const message = event.data;
    if (message.type === 'plan') {
        const c = message.config;
        device = c.device;
        scale = Number(c.model.id.includes('x4') ? 4 : 2);
        plan.textContent = `This device: ${c.model.name} on ${c.device === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)'} · ~${c.downloadMB} MB one-time download · licence ${c.model.license}`;
    } else if (message.type === 'progress') {
        progress.hidden = false;
        progress.value = message.progress;
        setStatus(message.text);
    } else if (message.type === 'done') {
        const { data, width, height, scale: usedScale } = message.result;
        const canvas = new OffscreenCanvas(width, height);
        canvas.getContext('2d')!.putImageData(new ImageData(rgbToRgba(data, width, height) as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        const url = URL.createObjectURL(blob);
        after.src = url;
        before.src = sourceUrl;
        download.href = url;
        download.hidden = false;
        compareCard.hidden = false;
        sizes.textContent = `Original ${formatSize(source!.width, source!.height)} → upscaled ×${usedScale} ${formatSize(width, height)} in ${(message.ms / 1000).toFixed(1)} s`;
        progress.hidden = true;
        runButton.disabled = false;
        setStatus('Done. Drag the slider to compare.', 'ok');
    } else if (message.type === 'error') {
        progress.hidden = true;
        runButton.disabled = !source;
        setStatus(message.message, 'error');
    }
};

function requestPlan() {
    plan.textContent = 'Checking your device…';
    worker.postMessage({ type: 'plan', model: modelSelect.value || undefined });
}

async function load(file: File | Blob | null | undefined) {
    if (!file || !file.type.startsWith('image/')) return setStatus('Please choose an image file.', 'error');
    source = await createImageBitmap(file);
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = URL.createObjectURL(file);
    runButton.disabled = false;
    download.hidden = true;
    setStatus(`Loaded ${formatSize(source.width, source.height)}.`);
}

function upscale() {
    if (!source) return;
    runButton.disabled = true;
    const limit = maxInputPixels(device, scale);
    const fitted = fitWithin(source.width, source.height, limit);
    const canvas = new OffscreenCanvas(fitted.width, fitted.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(source, 0, 0, fitted.width, fitted.height);
    const pixels = context.getImageData(0, 0, fitted.width, fitted.height);
    if (fitted.scaled) setStatus(`Large photo: working at ${formatSize(fitted.width, fitted.height)} to fit this device.`);
    worker.postMessage({ type: 'upscale', model: modelSelect.value || undefined, image: { data: pixels.data, width: pixels.width, height: pixels.height } }, [pixels.data.buffer]);
}

drop.addEventListener('click', () => fileInput.click());
drop.addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ') && fileInput.click());
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); void load(e.dataTransfer?.files[0]); });
fileInput.addEventListener('change', () => void load(fileInput.files?.[0]));
document.addEventListener('paste', e => void load([...(e.clipboardData?.files ?? [])][0]));
modelSelect.addEventListener('change', requestPlan);
runButton.addEventListener('click', upscale);
slider.addEventListener('input', () => { beforeClip.style.width = `${slider.value}%`; });

requestPlan();
