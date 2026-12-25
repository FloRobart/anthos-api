import axios from 'axios';
import { NextFunction, Request, Response } from 'express';
import AppConfig from '../../../../src/config/AppConfig';
import { authorizationValidator } from '../../../../src/core/middlewares/validators/auth_validator.middleware';
import { AppError } from '../../../../src/core/models/AppError.model';



/* The authentication server is replaced by a mock */
jest.mock('axios');
const axiosGetMock = axios.get as jest.Mock;

const USER_FROM_AUTHENTICATION_SERVER = {
    id: 42,
    email: 'user@anthos.fr',
    pseudo: 'user',
    auth_methods_id: 1,
    is_connected: true,
    is_verified_email: true,
    last_logout_at: '2026-11-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
};

/* The validated users stay in the cache of the middleware for the whole file: each test uses its own token */
let tokensCount = 0;



/**
 * Authorization middleware tests
 */
describe('Authorization middleware tests', () => {
    afterEach(() => {
        jest.useRealTimers();
    });


    it('Takes the user from the authentication server, never from the body sent by the client', async () => {
        axiosGetMock.mockResolvedValue({ status: 200, data: USER_FROM_AUTHENTICATION_SERVER });
        const request = buildRequest(buildAuthorizationHeader(), { user: { id: 1, email: 'victim@anthos.fr' } });
        const next = jest.fn();

        await authorizationValidator(request, {} as Response, next);

        expect(next).toHaveBeenCalledWith();
        expect(request.body.user).toEqual(USER_FROM_AUTHENTICATION_SERVER);
    });


    it('Empties the validated data, so that a client cannot prefill them in the body', async () => {
        axiosGetMock.mockResolvedValue({ status: 200, data: USER_FROM_AUTHENTICATION_SERVER });
        const request = buildRequest(buildAuthorizationHeader(), { tracks: [], validatedData: { params: { fingerprint: 'forged' } } });

        await authorizationValidator(request, {} as Response, jest.fn());

        expect(request.body.validatedData).toEqual({});
        expect(request.body.tracks).toEqual([]);
    });


    it('Limits the wait for the authentication server', async () => {
        axiosGetMock.mockResolvedValue({ status: 200, data: USER_FROM_AUTHENTICATION_SERVER });

        await authorizationValidator(buildRequest(buildAuthorizationHeader()), {} as Response, jest.fn());

        expect(axiosGetMock).toHaveBeenCalledWith(
            `${AppConfig.auth_app_url}/users`,
            expect.objectContaining({ timeout: AppConfig.auth_request_timeout }),
        );
    });


    it('Trusts a validated token for the duration of the cache, without asking the authentication server again', async () => {
        jest.useFakeTimers({ now: new Date('2026-12-12T10:00:00.000Z') });
        axiosGetMock.mockResolvedValue({ status: 200, data: USER_FROM_AUTHENTICATION_SERVER });
        const authorizationHeader = buildAuthorizationHeader();

        await authorizationValidator(buildRequest(authorizationHeader), {} as Response, jest.fn());
        jest.advanceTimersByTime(AppConfig.auth_cache_duration - 1000);
        const cachedRequest = buildRequest(authorizationHeader);
        await authorizationValidator(cachedRequest, {} as Response, jest.fn());

        expect(axiosGetMock).toHaveBeenCalledTimes(1);
        expect(cachedRequest.body.user).toEqual(USER_FROM_AUTHENTICATION_SERVER);

        jest.advanceTimersByTime(2000);
        await authorizationValidator(buildRequest(authorizationHeader), {} as Response, jest.fn());

        expect(axiosGetMock).toHaveBeenCalledTimes(2);
    });


    it('Never keeps a refused user in the cache', async () => {
        axiosGetMock.mockResolvedValue({ status: 200, data: { ...USER_FROM_AUTHENTICATION_SERVER, is_verified_email: false } });
        const authorizationHeader = buildAuthorizationHeader();

        await authorizationValidator(buildRequest(authorizationHeader), {} as Response, jest.fn());
        await authorizationValidator(buildRequest(authorizationHeader), {} as Response, jest.fn());

        expect(axiosGetMock).toHaveBeenCalledTimes(2);
    });


    it('Refuses a request without a valid Authorization header, without calling the authentication server', async () => {
        const next = jest.fn();

        await authorizationValidator(buildRequest('Bearer not-a-token'), {} as Response, next);

        expect(axiosGetMock).not.toHaveBeenCalled();
        expectRefusal(next, 401);
    });


    it('Refuses a user that the authentication server reports as disconnected', async () => {
        axiosGetMock.mockResolvedValue({ status: 200, data: { ...USER_FROM_AUTHENTICATION_SERVER, is_connected: false } });
        const next = jest.fn();

        await authorizationValidator(buildRequest(buildAuthorizationHeader()), {} as Response, next);

        expectRefusal(next, 401);
    });


    it('Refuses a user whose email address was never verified', async () => {
        axiosGetMock.mockResolvedValue({ status: 200, data: { ...USER_FROM_AUTHENTICATION_SERVER, is_verified_email: false } });
        const next = jest.fn();

        await authorizationValidator(buildRequest(buildAuthorizationHeader()), {} as Response, next);

        expectRefusal(next, 401);
    });


    it('Answers 503 when the authentication server does not answer', async () => {
        axiosGetMock.mockRejectedValue(new Error('timeout of 5000ms exceeded'));
        const next = jest.fn();

        await authorizationValidator(buildRequest(buildAuthorizationHeader()), {} as Response, next);

        expectRefusal(next, 503);
    });


    it('Keeps the status of the authentication server when it refuses the token', async () => {
        axiosGetMock.mockRejectedValue({ response: { status: 401 } });
        const next = jest.fn();

        await authorizationValidator(buildRequest(buildAuthorizationHeader()), {} as Response, next);

        expectRefusal(next, 401);
    });
});



/*=========*/
/* HELPERS */
/*=========*/
/**
 * Builds an Authorization header holding a token no other test uses.
 * @returns The header
 */
function buildAuthorizationHeader(): string {
    return `Bearer header.payload.signature${tokensCount++}`;
}

/**
 * Builds a request carrying an Authorization header and a body.
 * @param authorization The Authorization header
 * @param body The body of the request
 * @returns The request
 */
function buildRequest(authorization: string, body: object = {}): Request {
    return { headers: { authorization }, body } as unknown as Request;
}

/**
 * Checks that the middleware refused the request with an AppError of the given status.
 * @param next The next function given to the middleware
 * @param httpStatus The expected HTTP status
 */
function expectRefusal(next: jest.Mock<NextFunction> | jest.Mock, httpStatus: number): void {
    const error = next.mock.calls[0][0];

    expect(error).toBeInstanceOf(AppError);
    expect(error.httpStatus).toBe(httpStatus);
}
