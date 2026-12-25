import { createStreamToken, isStreamSigningKeyStrong, readStreamTokenUserId } from '../../../src/core/utils/stream_token';



const SIGNING_KEY = 'a-signing-key-of-at-least-thirty-two-characters';
const OTHER_SIGNING_KEY = 'another-signing-key-of-at-least-32-characters';
const ONE_HOUR = 60 * 60 * 1000;
const NOW = new Date('2026-12-12T10:00:00.000Z');



/**
 * Stream token tests
 */
describe('Stream token tests', () => {
    it('Gives back the user of a token until it expires', () => {
        const streamToken = createStreamToken(42, SIGNING_KEY, ONE_HOUR, NOW);

        expect(streamToken.expires_at).toEqual(new Date(NOW.getTime() + ONE_HOUR));
        expect(readStreamTokenUserId(streamToken.token, SIGNING_KEY, NOW)).toBe(42);
        expect(readStreamTokenUserId(streamToken.token, SIGNING_KEY, new Date(NOW.getTime() + ONE_HOUR - 1000))).toBe(42);
    });


    it('Refuses an expired token', () => {
        const streamToken = createStreamToken(42, SIGNING_KEY, ONE_HOUR, NOW);

        expect(readStreamTokenUserId(streamToken.token, SIGNING_KEY, new Date(NOW.getTime() + ONE_HOUR + 1000))).toBeNull();
    });


    it('Refuses a token signed with another key', () => {
        const streamToken = createStreamToken(42, OTHER_SIGNING_KEY, ONE_HOUR, NOW);

        expect(readStreamTokenUserId(streamToken.token, SIGNING_KEY, NOW)).toBeNull();
    });


    it('Refuses a token whose user or expiry was changed', () => {
        const [, expiry, signature] = createStreamToken(42, SIGNING_KEY, ONE_HOUR, NOW).token.split('.');

        expect(readStreamTokenUserId(`43.${expiry}.${signature}`, SIGNING_KEY, NOW)).toBeNull();
        expect(readStreamTokenUserId(`42.${Number(expiry) + 3600}.${signature}`, SIGNING_KEY, NOW)).toBeNull();
    });


    it.each(['', 'not-a-token', '42.1765540800', '42.1765540800.short', '0.99999999999.' + 'A'.repeat(43), '-1.1765540800.' + 'A'.repeat(43)])(
        'Refuses a malformed token (%s)', (token) => {
            expect(readStreamTokenUserId(token, SIGNING_KEY, NOW)).toBeNull();
        },
    );


    it('Accepts only a signing key of at least 32 characters', () => {
        expect(isStreamSigningKeyStrong('')).toBe(false);
        expect(isStreamSigningKeyStrong('a'.repeat(31))).toBe(false);
        expect(isStreamSigningKeyStrong('a'.repeat(32))).toBe(true);
    });
});
