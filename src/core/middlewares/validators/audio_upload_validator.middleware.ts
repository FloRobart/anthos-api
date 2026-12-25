import { Request, Response, NextFunction } from "express";
import AppConfig from "../../../config/AppConfig";
import { AppError } from "../../models/AppError.model";
import { buildCompressedBodyError } from "../../utils/body_parser_errors";



/* Types a music file can be sent as: the ones of the browsers, which name some audio containers as video
   (video/webm, video/mp4), and the type of any bytes. A JSON body would be read by the JSON parser instead */
const ACCEPTED_CONTENT_TYPE_PATTERN = /^(audio\/[\w.+-]+|video\/(webm|mp4|ogg)|application\/(octet-stream|ogg))\s*(;.*)?$/i;

/* Size of a body, in decimal digits only: at most 15 of them, which a JavaScript number holds exactly */
const CONTENT_LENGTH_PATTERN = /^\d{1,15}$/;

/* The only encoding a music file is accepted in: as it is */
const IDENTITY_ENCODING = "identity";



/**
 * Middleware checking the headers of an upload of a music file, before a single byte of its body is read:
 * a refused upload never reaches the disk. The body itself is read by the service, chunk by chunk.
 * - Content-Encoding: none (or identity). A compressed body would be stored compressed, under a fingerprint it does
 *   not have; a music file is already compressed anyway.
 * - Content-Type: a type of music file, or the one of any bytes.
 * - Content-Length: required, so that the quota and the free space are checked first, and at most MAX_TRACK_FILE_MEBIBYTES.
 * The size goes in req.body.validatedData.upload.size_bytes.
 * @throws AppError with status 411 without Content-Length, 413 above the limit, 415 for a compressed body or
 * another type, 400 for an empty or invalid size.
 */
export const audioUploadValidator = (req: Request, _res: Response, next: NextFunction) => {
    const contentEncoding = req.headers["content-encoding"];
    if (contentEncoding !== undefined && contentEncoding.trim().toLowerCase() !== IDENTITY_ENCODING) {
        next(buildCompressedBodyError());
        return;
    }

    if (!ACCEPTED_CONTENT_TYPE_PATTERN.test(req.headers["content-type"] ?? "")) {
        next(new AppError("The body must be the bytes of a music file", 415));
        return;
    }

    const contentLength = req.headers["content-length"];
    if (contentLength === undefined) {
        next(new AppError("Content-Length header required", 411));
        return;
    }

    try {
        const sizeBytes = parseUploadSize(contentLength);
        req.body = { ...req.body, validatedData: { ...req.body?.validatedData, upload: { size_bytes: sizeBytes } } };
        next();
    } catch (error) {
        next(error);
    }
};


/**
 * Reads the size of an upload from its Content-Length header.
 * @param contentLength The Content-Length header
 * @returns The size of the music file, in bytes
 * @throws AppError 400 if the size is not a positive decimal number, 413 if it is above MAX_TRACK_FILE_MEBIBYTES
 */
function parseUploadSize(contentLength: string): number {
    if (!CONTENT_LENGTH_PATTERN.test(contentLength)) throw new AppError("Invalid Content-Length header", 400);

    const sizeBytes = Number(contentLength);
    if (sizeBytes === 0) throw new AppError("The music file is empty", 400);
    if (sizeBytes > AppConfig.max_track_file_bytes) throw new AppError("Music file too large", 413);

    return sizeBytes;
}
