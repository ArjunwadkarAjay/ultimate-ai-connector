import { vi } from 'vitest';
import { base64Url } from '../../src/account/pkce';
import type { SignInHost } from '../../src/account/types';

/** A sign-in host that "visits" the authorization URL and answers like the provider would. */
export function fakeHost(answer: (authorizationUrl: URL, redirectUri: string) => Record<string, string>, platform: 'browser' | 'node' = 'node') {
    const visited: URL[] = [];
    const host: SignInHost & { visited: URL[]; options: unknown[] } = {
        platform,
        visited,
        options: [],
        async authorize(buildUrl, options) {
            host.options.push(options);
            const redirectUri = platform === 'node' ? `http://${options?.callbackHost ?? '127.0.0.1'}:${options?.port || 50000}${options?.callbackPath ?? '/callback'}` : 'https://app.example/';
            const url = new URL(await buildUrl(redirectUri));
            visited.push(url);
            return new URLSearchParams(answer(url, redirectUri));
        },
    };
    return host;
}

type Route = (request: { url: string; init?: RequestInit; body: string }) => Response | Promise<Response>;

/** Replace fetch with routes keyed by URL prefix; records every call. */
export function mockFetch(routes: Record<string, Route>) {
    const calls: Array<{ url: string; init?: RequestInit; body: string }> = [];
    const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = init?.body instanceof URLSearchParams ? init.body.toString() : typeof init?.body === 'string' ? init.body : '';
        calls.push({ url, init, body });
        const key = Object.keys(routes).sort((a, b) => b.length - a.length).find(prefix => url.startsWith(prefix));
        if (!key) return new Response(`no route for ${url}`, { status: 599 });
        return routes[key]({ url, init, body });
    });
    vi.stubGlobal('fetch', fn);
    return calls;
}

export const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

export function sse(events: unknown[]): Response {
    const text = events.map(event => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`).join('');
    return new Response(text, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

/** An RSA key pair and a function that signs ID tokens with it, plus the matching JWKS. */
export async function idTokenSigner(kid = `test-key-${crypto.randomUUID()}`) {
    const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const publicJwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
    const encode = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));
    return {
        jwks: { keys: [{ ...publicJwk, kid, use: 'sig' }] },
        async sign(claims: Record<string, unknown>, header: Record<string, unknown> = {}) {
            const head = encode({ alg: 'RS256', typ: 'JWT', kid, ...header });
            const body = encode(claims);
            const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${head}.${body}`));
            return `${head}.${body}.${base64Url(new Uint8Array(signature))}`;
        },
    };
}
