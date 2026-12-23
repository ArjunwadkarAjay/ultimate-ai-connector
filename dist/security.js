import { randomBytes, timingSafeEqual } from 'crypto';
/** A short code the user copies from the terminal into the web app (≈ 40 bits, readable). */
export function newPairingCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(8);
    const chars = Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}
export function samePairingCode(given, expected) {
    if (!given)
        return false;
    const a = Buffer.from(given.trim().toUpperCase());
    const b = Buffer.from(expected.toUpperCase());
    return a.length === b.length && timingSafeEqual(a, b);
}
/** Normalise an origin ("https://App.example.com/" → "https://app.example.com"). Throws for non-origins. */
export function normaliseOrigin(origin) {
    const url = new URL(origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:')
        throw new Error(`"${origin}" is not a web origin`);
    if (url.pathname !== '/' || url.search || url.hash)
        throw new Error(`"${origin}" must be an origin only, like https://app.example.com`);
    return url.origin;
}
export function originAllowed(origin, allowed) {
    if (!origin)
        return false;
    try {
        return allowed.includes(normaliseOrigin(origin));
    }
    catch {
        return false;
    }
}
/** Only loopback Host headers: a DNS-rebinding page (evil.example → 127.0.0.1) still sends its own name. */
export function hostAllowed(host, port) {
    if (!host)
        return false;
    return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host.toLowerCase());
}
/** Slows down guessing: after `limit` wrong codes, refuse everything for `lockMs`. */
export class FailureLimiter {
    limit;
    lockMs;
    now;
    failures = 0;
    lockedUntil = 0;
    constructor(limit = 10, lockMs = 60_000, now = () => Date.now()) {
        this.limit = limit;
        this.lockMs = lockMs;
        this.now = now;
    }
    locked() {
        return this.now() < this.lockedUntil;
    }
    fail() {
        if (++this.failures >= this.limit) {
            this.failures = 0;
            this.lockedUntil = this.now() + this.lockMs;
        }
    }
    succeed() {
        this.failures = 0;
    }
}
//# sourceMappingURL=security.js.map