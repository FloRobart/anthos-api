import { Request, Response } from 'express';
import AppConfig from '../../../../src/config/AppConfig';
import { audioUploadValidator } from '../../../../src/core/middlewares/validators/audio_upload_validator.middleware';
import { AppError } from '../../../../src/core/models/AppError.model';



/**
 * Audio upload validator tests
 */
describe('Audio upload validator tests', () => {
    it.each(['audio/mpeg', 'audio/flac', 'audio/ogg; codecs=opus', 'video/webm', 'application/octet-stream', 'AUDIO/MP4'])(
        'Accepts a music file sent as %s, and gives its size', (contentType) => {
            const request = buildRequest({ 'content-type': contentType, 'content-length': '5242880' });
            const next = jest.fn();

            audioUploadValidator(request, {} as Response, next);

            expect(next).toHaveBeenCalledWith();
            expect(request.body.validatedData.upload).toEqual({ size_bytes: 5242880 });
            expect(request.body.validatedData.params).toEqual({ fingerprint: 'kept' });
        },
    );


    it.each(['gzip', 'br', 'deflate'])('Refuses a body compressed with %s', (contentEncoding) => {
        const next = jest.fn();

        audioUploadValidator(buildRequest({ 'content-type': 'audio/mpeg', 'content-length': '10', 'content-encoding': contentEncoding }), {} as Response, next);

        expectRefusal(next, 415);
    });


    it.each(['application/json', 'text/plain', 'image/png', ''])('Refuses a body sent as "%s"', (contentType) => {
        const next = jest.fn();

        audioUploadValidator(buildRequest({ 'content-type': contentType, 'content-length': '10' }), {} as Response, next);

        expectRefusal(next, 415);
    });


    it('Asks for the size of the file before reading it', () => {
        const next = jest.fn();

        audioUploadValidator(buildRequest({ 'content-type': 'audio/mpeg' }), {} as Response, next);

        expectRefusal(next, 411);
    });


    it.each(['0', '-1', '1.5', 'abc', '1e6', '1234567890123456'])('Refuses the size "%s"', (contentLength) => {
        const next = jest.fn();

        audioUploadValidator(buildRequest({ 'content-type': 'audio/mpeg', 'content-length': contentLength }), {} as Response, next);

        expectRefusal(next, 400);
    });


    it('Refuses a file above the largest size, before reading it', () => {
        const next = jest.fn();

        audioUploadValidator(buildRequest({ 'content-type': 'audio/mpeg', 'content-length': String(AppConfig.max_track_file_bytes + 1) }), {} as Response, next);

        expectRefusal(next, 413);
    });
});



/*=========*/
/* HELPERS */
/*=========*/
/**
 * Builds a request of upload, whose path parameters were already validated.
 * @param headers The headers of the request
 * @returns The request
 */
function buildRequest(headers: Record<string, string>): Request {
    return { headers, body: { user: { id: 42 }, validatedData: { params: { fingerprint: 'kept' } } } } as unknown as Request;
}

/**
 * Checks that the middleware refused the request with an AppError of the given status.
 * @param next The next function given to the middleware
 * @param httpStatus The expected HTTP status
 */
function expectRefusal(next: jest.Mock, httpStatus: number): void {
    const error = next.mock.calls[0][0];

    expect(error).toBeInstanceOf(AppError);
    expect(error.httpStatus).toBe(httpStatus);
}
