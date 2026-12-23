import { base64UrlDecode } from './pkce.js';
/** Read a JWT's payload without checking it (for display only; use verifyIdToken to trust it). */
export function decodeJwt(token) {
    const part = token.split('.')[1];
    if (!part)
        throw new Error('Not a JWT');
    return JSON.parse(new TextDecoder().decode(base64UrlDecode(part)));
}
const jwksCache = new Map();
async function signingKeys(jwksUrl, refresh = false) {
    const cached = jwksCache.get(jwksUrl);
    if (cached && !refresh && Date.now() - cached.at < 3_600_000)
        return cached.keys;
    const response = await fetch(jwksUrl);
    if (!response.ok)
        throw new Error(`Could not load signing keys from ${jwksUrl} (${response.status})`);
    const { keys } = await response.json();
    jwksCache.set(jwksUrl, { keys, at: Date.now() });
    return keys;
}
/**
 * Verify an OpenID Connect ID token (RS256): signature against the issuer's JWKS, then issuer,
 * audience, expiry (60 s skew) and nonce. Returns the claims.
 */
export async function verifyIdToken(token, expected) {
    const [headerPart, payloadPart, signaturePart] = token.split('.');
    if (!headerPart || !payloadPart || !signaturePart)
        throw new Error('The ID token is not a JWT');
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerPart)));
    if (header.alg !== 'RS256' || !header.kid)
        throw new Error(`Unexpected ID token algorithm ${header.alg ?? 'none'}`);
    let jwk = (await signingKeys(expected.jwksUrl)).find(key => key.kid === header.kid);
    if (!jwk)
        jwk = (await signingKeys(expected.jwksUrl, true)).find(key => key.kid === header.kid);
    if (!jwk)
        throw new Error('The ID token was signed with an unknown key');
    const key = await globalThis.crypto.subtle.importKey('jwk', { ...jwk, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await globalThis.crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64UrlDecode(signaturePart), new TextEncoder().encode(`${headerPart}.${payloadPart}`));
    if (!valid)
        throw new Error('The ID token signature is not valid');
    const claims = decodeJwt(token);
    const now = Math.floor((expected.now ?? Date.now()) / 1000);
    if (claims.iss !== expected.issuer)
        throw new Error(`The ID token was issued by ${claims.iss}, not ${expected.issuer}`);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(expected.audience))
        throw new Error('The ID token was issued for a different client');
    if (typeof claims.exp !== 'number' || claims.exp + 60 < now)
        throw new Error('The ID token has expired');
    if (expected.nonce !== undefined && claims.nonce !== expected.nonce)
        throw new Error('The ID token answers a different sign-in (nonce mismatch)');
    if (!claims.sub)
        throw new Error('The ID token has no subject');
    return claims;
}
//# sourceMappingURL=jwt.js.map