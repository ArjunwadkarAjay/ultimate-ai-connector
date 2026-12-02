import { randomBytes, timingSafeEqual } from 'crypto';

/** A short code the user copies from the terminal into the web app (≈ 40 bits, readable). */
export function newPairingCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(8);
    const chars = Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

export function samePairingCode(given: string | undefined | null, expected: string): boolean {
    if (!given) return false;
    const a = Buffer.from(given.trim().toUpperCase());
    const b = Buffer.from(expected.toUpperCase());
    return a.length === b.length && timingSafeEqual(a, b);
}

/** Normalise an origin ("https://App.example.com/" → "https://app.example.com"). Throws for non-origins. */
export function normaliseOrigin(origin: string): string {
    const url = new URL(origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`"${origin}" is not a web origin`);
    if (url.pathname !== '/' || url.search || url.hash) throw new Error(`"${origin}" must be an origin only, like https://app.example.com`);
    return url.origin;
}

export function originAllowed(origin: string | undefined, allowed: string[]): boolean {
    if (!origin) return false;
    try {
        return allowed.includes(normaliseOrigin(origin));
    } catch {
        return false;
    }
}

/** Only loopback Host headers: a DNS-rebinding page (evil.example → 127.0.0.1) still sends its own name. */
export function hostAllowed(host: string | undefined, port: number): boolean {
    if (!host) return false;
    return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host.toLowerCase());
}

/** Slows down guessing: after `limit` wrong codes, refuse everything for `lockMs`. */
export class FailureLimiter {
    private failures = 0;
    private lockedUntil = 0;
    constructor(private readonly limit = 10, private readonly lockMs = 60_000, private readonly now = () => Date.now()) {}
    locked(): boolean {
        return this.now() < this.lockedUntil;
    }
    fail(): void {
        if (++this.failures >= this.limit) {
            this.failures = 0;
            this.lockedUntil = this.now() + this.lockMs;
        }
    }
    succeed(): void {
        this.failures = 0;
    }
}
