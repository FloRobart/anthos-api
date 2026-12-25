import { Request, Response } from 'express';
import AppConfig from '../../../../src/config/AppConfig';
import { streamTokenValidator } from '../../../../src/core/middlewares/validators/stream_token_validator.middleware';
import { AppError } from '../../../../src/core/models/AppError.model';
import { createStreamToken } from '../../../../src/core/utils/stream_token';



/**
 * Stream token validator tests
 */
describe('Stream token validator tests', () => {
    it('Gives the user of a valid token, and replaces whatever the body held', () => {
        const { token } = createStreamToken(42, AppConfig.stream_signing_key, 60 * 1000);
        const request = buildRequest({ token }, { user: { id: 1 }, validatedData: { params: { fingerprint: 'forged' } } });
        const next = jest.fn();

        streamTokenValidator(request, {} as Response, next);

        expect(next).toHaveBeenCalledWith();
        expect(request.body).toEqual({ user: { id: 42 }, validatedData: {} });
    });


    it.each([
        ['no token', {}],
        ['a forged token', { token: '42.99999999999.' + 'A'.repeat(43) }],
        ['several tokens', { token: ['first', 'second'] }],
    ])('Refuses a request with %s', (_description, query) => {
        const next = jest.fn();

        streamTokenValidator(buildRequest(query), {} as Response, next);

        const error = next.mock.calls[0][0];
        expect(error).toBeInstanceOf(AppError);
        expect(error.httpStatus).toBe(401);
    });
});



/*=========*/
/* HELPERS */
/*=========*/
/**
 * Builds a request of stream.
 * @param query The query string of the request
 * @param body The body of the request
 * @returns The request
 */
function buildRequest(query: object, body: object = {}): Request {
    return { query, body } as unknown as Request;
}
