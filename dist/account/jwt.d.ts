export interface IdTokenClaims {
    iss: string;
    sub: string;
    aud: string | string[];
    exp: number;
    iat?: number;
    nonce?: string;
    email?: string;
    name?: string;
    [claim: string]: unknown;
}
/** Read a JWT's payload without checking it (for display only; use verifyIdToken to trust it). */
export declare function decodeJwt<T = Record<string, unknown>>(token: string): T;
/**
 * Verify an OpenID Connect ID token (RS256): signature against the issuer's JWKS, then issuer,
 * audience, expiry (60 s skew) and nonce. Returns the claims.
 */
export declare function verifyIdToken(token: string, expected: {
    jwksUrl: string;
    issuer: string;
    audience: string;
    nonce?: string;
    now?: number;
}): Promise<IdTokenClaims>;
