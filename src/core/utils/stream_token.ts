import { createHmac, timingSafeEqual } from 'node:crypto';



/* Shortest signing key accepted: a short key could be found by trying every key */
const STREAM_SIGNING_KEY_MIN_LENGTH = 32;

/* A token: the id of the user, the time it expires (seconds since 1970) and the signature of both, separated by
   dots. The signature is a SHA-256 HMAC in base64url: 43 characters. Every part has a bounded length, so that
   no token can make the pattern backtrack */
const STREAM_TOKEN_PATTERN = /^(\d{1,10})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/;

const MILLISECONDS_PER_SECOND = 1000;



/**
 * Token opening the music files of a user, until it expires.
 */
export type StreamToken = {
    token: string;
    expires_at: Date;
};



/**
 * Tells whether a signing key is long enough to sign the stream tokens.
 * @param signingKey The signing key
 * @returns true if the key holds at least STREAM_SIGNING_KEY_MIN_LENGTH characters
 */
export function isStreamSigningKeyStrong(signingKey: string): boolean {
    return signingKey.length >= STREAM_SIGNING_KEY_MIN_LENGTH;
}


/**
 * Creates a token opening the music files of a user. A browser cannot add an Authorization header to the request
 * of an audio element: the token travels in the URL of the file instead. It holds no secret of the user: only its
 * id and the time it expires, signed by the API, which checks it without asking anybody.
 * @param userId The ID of the user
 * @param signingKey The key signing the tokens
 * @param duration The time during which the token is valid, in milliseconds
 * @param now The current time
 * @returns The token, and the time it expires
 */
export function createStreamToken(userId: number, signingKey: string, duration: number, now: Date = new Date()): StreamToken {
    const expiresAtSeconds = Math.floor((now.getTime() + duration) / MILLISECONDS_PER_SECOND);
    const payload = `${userId}.${expiresAtSeconds}`;

    return {
        token: `${payload}.${sign(payload, signingKey)}`,
        expires_at: new Date(expiresAtSeconds * MILLISECONDS_PER_SECOND),
    };
}


/**
 * Reads the user a stream token opens the music files of.
 * @param token The token, as the client sent it
 * @param signingKey The key signing the tokens
 * @param now The current time
 * @returns The ID of the user, or null when the token is malformed, forged or expired
 */
export function readStreamTokenUserId(token: string, signingKey: string, now: Date = new Date()): number | null {
    const tokenParts = STREAM_TOKEN_PATTERN.exec(token);
    if (!tokenParts) return null;

    const [, userIdText, expiresAtText, signature] = tokenParts;
    if (!isSignatureValid(`${userIdText}.${expiresAtText}`, signature, signingKey)) return null;
    if (Number(expiresAtText) * MILLISECONDS_PER_SECOND <= now.getTime()) return null;

    const userId = Number(userIdText);
    return userId >= 1 ? userId : null;
}



/**
 * Signs the content of a token.
 * @param payload The content of the token: the id of the user and the time it expires
 * @param signingKey The key signing the tokens
 * @returns The signature, in base64url
 */
function sign(payload: string, signingKey: string): string {
    return createHmac('sha256', signingKey).update(payload).digest('base64url');
}

/**
 * Compares the signature of a token with the one the API computes, in a constant time: the time of the
 * comparison tells nothing about the number of correct characters of a forged signature.
 * @param payload The content of the token
 * @param signature The signature the token carries
 * @param signingKey The key signing the tokens
 * @returns true if the signature is the one of the API
 */
function isSignatureValid(payload: string, signature: string, signingKey: string): boolean {
    const expectedSignature = Buffer.from(sign(payload, signingKey));
    const receivedSignature = Buffer.from(signature);

    return expectedSignature.length === receivedSignature.length && timingSafeEqual(expectedSignature, receivedSignature);
}
