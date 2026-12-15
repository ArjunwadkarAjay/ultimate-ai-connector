import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleSignInCallback, hasSavedSignIn, LocalStorageAccountStore, PopupSignInHost, reserveSignInWindow } from '../src/engines/AccountBrowserEngine';
import { BrowserEngine } from '../src/BrowserEngine';
import { createBrowserEngine } from '../src/BrowserEngine';

beforeEach(() => localStorage.clear());
afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('LocalStorageAccountStore', () => {
    it('keeps values under a site-only prefix', async () => {
        const store = new LocalStorageAccountStore();
        await store.set('credential:openrouter', { secret: 'k' });
        expect(localStorage.getItem('uac:account:credential:openrouter')).toBe('{"secret":"k"}');
        expect(await store.get('credential:openrouter')).toEqual({ secret: 'k' });
        await store.remove('credential:openrouter');
        expect(await store.get('credential:openrouter')).toBeUndefined();
        localStorage.setItem('uac:account:broken', '{');
        expect(await store.get('broken')).toBeUndefined();
    });
});

describe('sign-in popup', () => {
    it('opens the window in the click, sends the provider this page as callback, and returns the answer', async () => {
        const popup = { closed: false, close: vi.fn(), location: { href: '', search: '' } };
        const open = vi.fn(() => popup);
        vi.stubGlobal('open', open);
        const host = new PopupSignInHost();
        const answer = host.authorize(async redirectUri => `https://provider.test/auth?state=s1&callback=${encodeURIComponent(redirectUri)}`);
        await vi.waitFor(() => expect(popup.location.href).toContain('provider.test'));
        expect(open).toHaveBeenCalledWith('', 'ultimate-ai-connector-signin', expect.stringContaining('popup'));
        expect(popup.location.href).toContain(encodeURIComponent(`${location.origin}${location.pathname}`));
        expect(localStorage.getItem('uac:signin:s1')).not.toBeNull();

        // The popup comes back to this site: the opener can read its address.
        popup.location.search = '?code=c1&state=s1';
        const params = await answer;
        expect(params.get('code')).toBe('c1');
        expect(popup.close).toHaveBeenCalled();
        // Kept as done, so a popup that loads late still closes itself without answering again.
        expect(JSON.parse(localStorage.getItem('uac:signin:s1')!)).toMatchObject({ done: true });
    });

    it('takes the answer from the callback page through BroadcastChannel', async () => {
        const popup = { closed: false, close: vi.fn(), location: { href: '' } as any };
        Object.defineProperty(popup.location, 'search', { get: () => { throw new Error('cross-origin'); } });
        vi.stubGlobal('open', () => popup);
        const answer = new PopupSignInHost().authorize(() => 'https://provider.test/auth?state=s2', { callbackUrl: 'https://app.test/callback' });
        await vi.waitFor(() => expect(localStorage.getItem('uac:signin:s2')).not.toBeNull());

        // What the callback page does when it loads with ?code=…&state=s2.
        const fakeLocation = { search: '?code=c2&state=s2', pathname: '/callback', hash: '' } as Location;
        expect(handleSignInCallback(fakeLocation)).toBe(true);
        expect((await answer).get('code')).toBe('c2');
        // A late duplicate load is still recognised (and closes), but does not answer again.
        expect(handleSignInCallback(fakeLocation)).toBe(true);
    });

    it('fails clearly when the popup is blocked or the user closes it', async () => {
        vi.stubGlobal('open', () => null);
        await expect(new PopupSignInHost().authorize(() => 'https://provider.test/?state=x')).rejects.toThrow(/blocked the sign-in window/);

        vi.useFakeTimers();
        const popup = { closed: false, close: vi.fn(), location: { href: '' } as any };
        Object.defineProperty(popup.location, 'search', { get: () => { throw new Error('cross-origin'); } });
        vi.stubGlobal('open', () => popup);
        const answer = new PopupSignInHost().authorize(() => 'https://provider.test/?state=y');
        let outcome: unknown;
        answer.then(value => (outcome = value), error => (outcome = error));
        await vi.advanceTimersByTimeAsync(1000);
        popup.closed = true;
        // Looks closed: still waits a while for an answer from an isolated popup…
        await vi.advanceTimersByTimeAsync(5000);
        expect(outcome).toBeUndefined();
        // …then reports it closed.
        await vi.advanceTimersByTimeAsync(11_000);
        expect(String(outcome)).toMatch(/closed/);
    });

    it('takes a late answer from a popup the browser cut off (COOP)', async () => {
        const popup = { closed: true, close: vi.fn(), location: { href: '' } as any };
        vi.stubGlobal('open', () => popup);
        const answer = new PopupSignInHost().authorize(() => 'https://provider.test/auth?state=s3');
        await vi.waitFor(() => expect(localStorage.getItem('uac:signin:s3')).not.toBeNull());
        await new Promise(r => setTimeout(r, 600));
        expect(handleSignInCallback({ search: '?code=c3&state=s3', pathname: '/', hash: '' } as Location)).toBe(true);
        expect((await answer).get('code')).toBe('c3');
    });

    it('ignores pages that are not a pending sign-in callback', () => {
        expect(handleSignInCallback({ search: '?code=1&state=unknown', pathname: '/', hash: '' } as Location)).toBe(false);
        expect(handleSignInCallback({ search: '', pathname: '/', hash: '' } as Location)).toBe(false);
    });
});

describe('sign-in window reserved in the click (Safari)', () => {
    it('the sign-in reuses the window opened in the click', async () => {
        const popup = { closed: false, close: vi.fn(), document: { title: '', body: { innerHTML: '' } }, location: { href: '', search: '' } };
        const open = vi.fn(() => popup);
        vi.stubGlobal('open', open);
        const release = reserveSignInWindow();
        expect(open).toHaveBeenCalledTimes(1);
        const answer = new PopupSignInHost().authorize(async () => 'https://provider.test/auth?state=r1');
        await vi.waitFor(() => expect(popup.location.href).toContain('provider.test'));
        expect(open).toHaveBeenCalledTimes(1); // no second window.open, which Safari would block
        release(); // used by the sign-in: not closed by the release
        expect(popup.close).not.toHaveBeenCalled();
        popup.location.search = '?code=c&state=r1';
        expect((await answer).get('code')).toBe('c');
    });

    it('closes the reserved window when no sign-in uses it', () => {
        const popup = { closed: false, close: vi.fn(), document: { title: '', body: { innerHTML: '' } } };
        vi.stubGlobal('open', () => popup);
        reserveSignInWindow()();
        expect(popup.close).toHaveBeenCalled();
    });

    it('BrowserEngine.prepareSignIn opens a window only for providers that sign in through one', () => {
        const popup = { closed: false, close: vi.fn(), document: { title: '', body: { innerHTML: '' } } };
        const open = vi.fn(() => popup);
        vi.stubGlobal('open', open);
        const engine = new BrowserEngine({ logger: false });
        engine.prepareSignIn('puter')();
        expect(open).not.toHaveBeenCalled();
        engine.prepareSignIn('openrouter')();
        expect(open).toHaveBeenCalledTimes(1);
        expect(popup.close).toHaveBeenCalled();
    });

    it('hasSavedSignIn reads the saved accounts synchronously', () => {
        expect(hasSavedSignIn('openrouter')).toBe(false);
        localStorage.setItem('uac:account:accounts:openrouter', '{}');
        expect(hasSavedSignIn('openrouter')).toBe(true);
        localStorage.removeItem('uac:account:accounts:openrouter');
    });
});

describe('BrowserEngine', () => {
    it('creates the account engine for forceEngine "account"', () => {
        const engine = createBrowserEngine('account') as any;
        expect(typeof engine.signIn).toBe('function');
        expect(typeof engine.signOut).toBe('function');
    });
});
