import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../core/models/AppError.model';
import * as logger from '../../core/utils/logger';
import * as StreamsService from './streams.service';
import { StreamFile } from './streams.types';



/* The bytes of a fingerprint never change: the browser of the user may keep them as long as it likes, for this
   user only. Only a file actually sent carries it: an error stays "no-store" */
const IMMUTABLE_CACHE_CONTROL = "private, max-age=31536000, immutable";

/* Codes of the errors of a stream: a file missing from the disk, and a client gone before its file was sent */
const FILE_NOT_FOUND_ERROR_CODE = "ENOENT";
const REQUEST_ABORTED_ERROR_CODE = "ECONNABORTED";



/*========*/
/* SELECT */
/*========*/
/**
 * Send the music file of a track of a user. A range of its bytes (Range header) is sent alone, with a 206: an audio
 * element asks the part it plays, and jumps elsewhere in the file without downloading what lies before.
 * @param req.body.user The user object containing the user ID, given by the stream token.
 * @param req.body.validatedData.params.fingerprint The fingerprint of the track.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const selectTrackFile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;
        const fingerprint: string = req.body.validatedData.params.fingerprint;

        const trackFile = await StreamsService.selectTrackFile(userId, fingerprint);
        sendStreamFile(res, next, trackFile);
    } catch (error) {
        next(error);
    }
};

/**
 * Send the cover of a track of a user, read from the tags of its music file.
 * @param req.body.user The user object containing the user ID, given by the stream token.
 * @param req.body.validatedData.params.fingerprint The fingerprint of the track.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const selectCoverFile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;
        const fingerprint: string = req.body.validatedData.params.fingerprint;

        const coverFile = await StreamsService.selectCoverFile(userId, fingerprint);
        sendStreamFile(res, next, coverFile);
    } catch (error) {
        next(error);
    }
};


/*========*/
/* INSERT */
/*========*/
/**
 * Create a token opening the music files of a user, for the streams.
 * @param req.body.user The user object containing the user ID.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const insertStreamToken = (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;

        const streamToken = StreamsService.insertStreamToken(userId);
        res.status(201).json(streamToken);
    } catch (error) {
        next(error);
    }
};



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Send a file of the storage, read from the disk chunk by chunk: a stream only holds a small buffer in memory.
 * A request for a range of bytes gets only these bytes (206), and a HEAD request only the headers.
 * The headers of the cache are only set once the file is found, so that an error is never kept like a file. The
 * Pragma header of the HTTP/1.0 caches is removed: it would forbid them to keep the file, and an error still carries
 * "Cache-Control: no-store", which every cache of today follows.
 * The dot files are allowed: the path is built by the API from a fingerprint, never sent by the client, and the
 * storage may lie in a folder whose name starts with a dot.
 * @param res The response object.
 * @param next The next middleware function.
 * @param file The file to send, with its type.
 */
function sendStreamFile(res: Response, next: NextFunction, file: StreamFile): void {
    const sendOptions = {
        headers: { "Content-Type": file.mime_type, "Cache-Control": IMMUTABLE_CACHE_CONTROL },
        cacheControl: false,
        dotfiles: "allow" as const,
    };

    res.removeHeader("Pragma");
    res.sendFile(file.path, sendOptions, (error?: Error) => {
        if (error) handleStreamError(res, next, error);
    });
}

/**
 * Handle an error of a stream. Before the bytes are sent, the error middleware answers it as usual (a file missing
 * from the disk is a 404, a range beyond the end of the file a 416), without the headers of the cache of the file.
 * Once the bytes are sent, or when the client is gone, nobody reads an answer any more: the client stopped listening
 * (an audio element jumping elsewhere in the file does it all the time) or the connection broke.
 * @param res The response object.
 * @param next The next middleware function.
 * @param error The error thrown while sending the file.
 */
function handleStreamError(res: Response, next: NextFunction, error: Error): void {
    const errorCode = (error as { code?: unknown }).code;

    if (res.headersSent || errorCode === REQUEST_ABORTED_ERROR_CODE) {
        logger.debug("Stream stopped halfway:", error.message);
        return;
    }

    res.set("Cache-Control", "no-store");
    res.removeHeader("ETag");
    res.removeHeader("Last-Modified");

    next(errorCode === FILE_NOT_FOUND_ERROR_CODE ? new AppError("No music file found", 404) : error);
}
