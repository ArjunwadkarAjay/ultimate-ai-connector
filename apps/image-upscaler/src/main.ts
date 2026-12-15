import '../../shared/style.css';
import './upscaler.css';
import { fitWithin, formatSize, maxInputPixels, rgbToRgba } from './pixels';
import { initPrefs } from '../../shared/prefs';
import { answerConsent, mountAskToggle } from '../../shared/consent';
import { dict } from './i18n';

const { t, onLanguage } = initPrefs(dict);
// Models download automatically; this switch (off by default) makes the app ask first.
const askDownloads = mountAskToggle('ask-downloads');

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
const fname = $<HTMLSpanElement>('fname');

/** The clipped original must be exactly as wide as the displayed result for the slider to line up. */
const alignBefore = () => { before.style.width = `${compare.clientWidth}px`; };
after.addEventListener('load', alignBefore);
window.addEventListener('resize', alignBefore);

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let source: ImageBitmap | null = null;
let sourceUrl = '';
let device = 'wasm';
let scale = 2;
let planConfig: any = null;
let lastResult: { width: number; height: number; scale: number; ms: number } | null = null;

function renderPlan() {
    plan.classList.toggle('loading', !planConfig);
    if (!planConfig) return void (plan.textContent = t('checking'));
    const c = planConfig;
    plan.textContent = t('plan', { model: c.model.name, device: t(c.device === 'webgpu' ? 'gpu' : 'cpu'), mb: c.downloadMB, license: c.model.license });
}
function renderSizes() {
    if (!lastResult || !source) return;
    sizes.textContent = t('sizes', { from: formatSize(source.width, source.height), scale: lastResult.scale, to: formatSize(lastResult.width, lastResult.height), secs: (lastResult.ms / 1000).toFixed(1) });
}
onLanguage(() => { renderPlan(); renderSizes(); });

/** 'busy' shows a spinner before the text while work is running. */
function setStatus(text: string, kind: '' | 'error' | 'ok' | 'busy' = '') {
    status.textContent = text;
    status.className = kind === 'busy' ? 'muted loading' : kind || 'muted';
}

worker.onmessage = async (event: MessageEvent) => {
    const message = event.data;
    if (answerConsent(worker, t, message)) return;
    if (message.type === 'plan') {
        const c = message.config;
        device = c.device;
        scale = Number(c.model.id.includes('x4') ? 4 : 2);
        planConfig = c;
        renderPlan();
    } else if (message.type === 'progress') {
        progress.hidden = false;
        progress.value = message.progress;
        setStatus(message.text, 'busy');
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
        if (message.config?.device) {
            device = message.config.device;
            if (planConfig && planConfig.device !== device) { planConfig = { ...planConfig, device }; renderPlan(); }
        }
        if (message.config?.warnings?.length) console.warn(message.config.warnings.join('\n'));
        lastResult = { width, height, scale: usedScale, ms: message.ms };
        renderSizes();
        progress.hidden = true;
        runButton.disabled = false;
        setStatus(t('done'), 'ok');
    } else if (message.type === 'error') {
        progress.hidden = true;
        runButton.disabled = !source;
        setStatus(message.declined ? t('declined') : message.message, message.declined ? '' : 'error');
    }
};

function requestPlan() {
    planConfig = null;
    renderPlan();
    worker.postMessage({ type: 'plan', model: modelSelect.value || undefined });
}

async function load(file: File | Blob | null | undefined) {
    if (!file || !file.type.startsWith('image/')) return setStatus(t('notImage'), 'error');
    source = await createImageBitmap(file);
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = URL.createObjectURL(file);
    fname.textContent = file instanceof File ? file.name : t('pasted');
    fname.hidden = false;
    runButton.disabled = false;
    download.hidden = true;
    setStatus(t('loaded', { size: formatSize(source.width, source.height) }));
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
    setStatus(fitted.scaled ? t('large', { size: formatSize(fitted.width, fitted.height) }) : t('working'), 'busy');
    worker.postMessage({ type: 'upscale', model: modelSelect.value || undefined, image: { data: pixels.data, width: pixels.width, height: pixels.height }, askDownloads: askDownloads() }, [pixels.data.buffer]);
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
