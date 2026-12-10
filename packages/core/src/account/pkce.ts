/** PKCE (RFC 7636, S256) and random values, with WebCrypto (browsers and Node 20+). */

function subtle(): SubtleCrypto {
    const crypto = (globalThis as { crypto?: Crypto }).crypto;
    if (!crypto?.subtle) throw new Error('Signing in needs WebCrypto (a secure https:// page, or Node 20+).');
    return crypto.subtle;
}

export function base64Url(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
}

/** A URL-safe random string with `bytes` bytes of entropy. */
export function randomToken(bytes = 32): string {
    const buffer = new Uint8Array(bytes);
    globalThis.crypto.getRandomValues(buffer);
    return base64Url(buffer);
}

export function randomUuid(): string {
    return globalThis.crypto.randomUUID();
}

/** The S256 code challenge for a verifier: base64url(SHA-256(verifier)) without padding. */
export async function codeChallenge(verifier: string): Promise<string> {
    const digest = await subtle().digest('SHA-256', new TextEncoder().encode(verifier));
    return base64Url(new Uint8Array(digest));
}

export interface PkcePair {
    verifier: string;
    challenge: string;
}

export async function createPkce(): Promise<PkcePair> {
    const verifier = randomToken(48);
    return { verifier, challenge: await codeChallenge(verifier) };
}
