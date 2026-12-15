/**
 * Download consent for the example apps whose engine runs in a Web Worker. Downloads are automatic
 * by default; the "Ask before downloading models" switch makes the worker ask the page first.
 *
 * Page:   const ask = mountAskToggle('ask-downloads', t); answerConsent(worker, t, message)
 * Worker: const consent = workerConsent(post); new UltimateAIConnector({ onDownloadRequest: consent.onDownloadRequest })
 */

/** The fields of the engine's DownloadRequest the dialog shows (apps/shared has no package dependencies). */
interface DownloadRequest {
    modelName: string;
    downloadMB: number;
    license?: string;
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;
type Post = (message: unknown) => void;

const KEY = 'uac:ask-downloads';

/** Whether the user turned on "Ask before downloading models" (off by default). */
export function askBeforeDownloads(): boolean {
    try {
        return localStorage.getItem(KEY) === '1';
    } catch {
        return false;
    }
}

/** Wire the checkbox with id `id` to the saved choice. Returns a getter for the current value. */
export function mountAskToggle(id: string): () => boolean {
    const box = document.getElementById(id) as HTMLInputElement | null;
    if (box) {
        box.checked = askBeforeDownloads();
        box.addEventListener('change', () => {
            try {
                localStorage.setItem(KEY, box.checked ? '1' : '0');
            } catch {
                // private mode: the choice lasts for this page
            }
        });
    }
    return () => box?.checked ?? askBeforeDownloads();
}

const size = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);

/** Ask with a modal dialog. Resolves true to download. */
export function confirmDownload(request: DownloadRequest, t: Translate): Promise<boolean> {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.className = 'consent';
        dialog.setAttribute('aria-labelledby', 'consent-title');
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        dialog.innerHTML = `
            <h2 id="consent-title">${esc(t('consentTitle'))}</h2>
            <p>${esc(t('consentBody', { model: request.modelName, size: size(request.downloadMB) }))}</p>
            ${request.license ? `<p class="muted">${esc(t('consentLicense', { license: request.license }))}</p>` : ''}
            <div class="row"><button type="button" data-answer="no">${esc(t('consentDecline'))}</button><button type="button" class="primary" data-answer="yes" autofocus>${esc(t('consentAllow'))}</button></div>`;
        const finish = (allowed: boolean) => {
            dialog.close();
            dialog.remove();
            resolve(allowed);
        };
        dialog.querySelectorAll<HTMLButtonElement>('[data-answer]').forEach(button => {
            button.onclick = () => finish(button.dataset.answer === 'yes');
        });
        dialog.addEventListener('cancel', event => {
            event.preventDefault();
            finish(false);
        });
        document.body.append(dialog);
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
    });
}

/** Page side: answer a worker's consent message. Returns false for any other message. */
export function answerConsent(worker: Worker, t: Translate, message: { type?: string; id?: number; request?: DownloadRequest }): boolean {
    if (message?.type !== 'consent' || !message.request) return false;
    void confirmDownload(message.request, t).then(allowed => worker.postMessage({ type: 'consent-answer', id: message.id, allowed }));
    return true;
}

/** Worker side: an `onDownloadRequest` that asks the page, and the handler for the page's answers. */
export function workerConsent(post: Post) {
    let next = 0;
    const waiting = new Map<number, (allowed: boolean) => void>();
    return {
        onDownloadRequest(request: DownloadRequest): Promise<boolean> {
            const id = ++next;
            return new Promise<boolean>(resolve => {
                waiting.set(id, resolve);
                post({ type: 'consent', id, request });
            });
        },
        /** Handle a message from the page; true when it was a consent answer. */
        answer(message: { type?: string; id?: number; allowed?: boolean }): boolean {
            if (message?.type !== 'consent-answer') return false;
            waiting.get(message.id!)?.(Boolean(message.allowed));
            waiting.delete(message.id!);
            return true;
        },
    };
}
