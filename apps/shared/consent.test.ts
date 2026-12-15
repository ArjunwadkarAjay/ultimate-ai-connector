import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerConsent, askBeforeDownloads, confirmDownload, mountAskToggle, workerConsent } from './consent';

const t = (key: string, vars: Record<string, string | number> = {}) => `${key}${Object.values(vars).length ? `(${Object.values(vars).join(',')})` : ''}`;
const request = { modelName: 'Whisper', downloadMB: 1638, license: 'MIT' };

afterEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
});

describe('download consent for the worker apps', () => {
    it('remembers the "ask before downloading" switch, off by default', () => {
        document.body.innerHTML = '<input id="ask" type="checkbox" />';
        expect(askBeforeDownloads()).toBe(false);
        const ask = mountAskToggle('ask');
        const box = document.getElementById('ask') as HTMLInputElement;
        box.checked = true;
        box.dispatchEvent(new Event('change'));
        expect(ask()).toBe(true);
        expect(askBeforeDownloads()).toBe(true);
        expect(mountAskToggle('missing')()).toBe(true);
    });

    it('asks with a dialog showing the model, size and licence', async () => {
        const answer = confirmDownload(request, t);
        const dialog = document.querySelector('dialog')!;
        expect(dialog.textContent).toContain('consentBody(Whisper,1.6 GB)');
        expect(dialog.textContent).toContain('consentLicense(MIT)');
        dialog.querySelector<HTMLButtonElement>('[data-answer="yes"]')!.click();
        expect(await answer).toBe(true);
        expect(document.querySelector('dialog')).toBeNull();

        const declined = confirmDownload({ modelName: 'x', downloadMB: 6 }, t);
        expect(document.querySelector('dialog')!.textContent).toContain('6 MB');
        document.querySelector('dialog')!.dispatchEvent(new Event('cancel'));
        expect(await declined).toBe(false);
    });

    it('carries the question from the worker to the page and the answer back', async () => {
        const posted: any[] = [];
        const consent = workerConsent(message => posted.push(message));
        const pending = consent.onDownloadRequest(request as never);
        expect(posted[0]).toEqual({ type: 'consent', id: 1, request });

        const worker = { postMessage: vi.fn() } as unknown as Worker;
        expect(answerConsent(worker, t, { type: 'progress' })).toBe(false);
        expect(answerConsent(worker, t, posted[0])).toBe(true);
        document.querySelector<HTMLButtonElement>('[data-answer="no"]')!.click();
        await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledWith({ type: 'consent-answer', id: 1, allowed: false }));

        expect(consent.answer({ type: 'other' })).toBe(false);
        expect(consent.answer((worker.postMessage as any).mock.calls[0][0])).toBe(true);
        expect(await pending).toBe(false);
    });
});
