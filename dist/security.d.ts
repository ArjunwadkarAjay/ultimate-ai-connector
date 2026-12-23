/** A short code the user copies from the terminal into the web app (≈ 40 bits, readable). */
export declare function newPairingCode(): string;
export declare function samePairingCode(given: string | undefined | null, expected: string): boolean;
/** Normalise an origin ("https://App.example.com/" → "https://app.example.com"). Throws for non-origins. */
export declare function normaliseOrigin(origin: string): string;
export declare function originAllowed(origin: string | undefined, allowed: string[]): boolean;
/** Only loopback Host headers: a DNS-rebinding page (evil.example → 127.0.0.1) still sends its own name. */
export declare function hostAllowed(host: string | undefined, port: number): boolean;
/** Slows down guessing: after `limit` wrong codes, refuse everything for `lockMs`. */
export declare class FailureLimiter {
    private readonly limit;
    private readonly lockMs;
    private readonly now;
    private failures;
    private lockedUntil;
    constructor(limit?: number, lockMs?: number, now?: () => number);
    locked(): boolean;
    fail(): void;
    succeed(): void;
}
