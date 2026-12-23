/** PKCE (RFC 7636, S256) and random values, with WebCrypto (browsers and Node 20+). */
export declare function base64Url(bytes: Uint8Array): string;
export declare function base64UrlDecode(value: string): Uint8Array<ArrayBuffer>;
/** A URL-safe random string with `bytes` bytes of entropy. */
export declare function randomToken(bytes?: number): string;
export declare function randomUuid(): string;
/** The S256 code challenge for a verifier: base64url(SHA-256(verifier)) without padding. */
export declare function codeChallenge(verifier: string): Promise<string>;
export interface PkcePair {
    verifier: string;
    challenge: string;
}
export declare function createPkce(): Promise<PkcePair>;
