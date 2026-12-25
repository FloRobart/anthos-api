import { Request, Response, NextFunction, RequestHandler } from "express";
import AppConfig from "../../config/AppConfig";



/* Seconds after which a refused client may try again */
const RETRY_AFTER_SECONDS = "1";



/**
 * Builds a middleware limiting the number of requests handled at the same time by the routes it protects.
 * Each upload writes a music file on the disk and each stream holds a file open: without a cap, a burst of them
 * would exhaust the disk bandwidth or the file descriptors of the container. The counter lives in the process:
 * each instance of the API has its own.
 * @param maxConcurrentRequests The number of requests handled at the same time, beyond which the others are refused
 * @returns Express middleware answering 503 with a Retry-After header while the maximum is reached
 */
export const buildConcurrencyLimiter = (maxConcurrentRequests: number): RequestHandler => {
    let inFlightRequests = 0;

    return (_req: Request, res: Response, next: NextFunction) => {
        if (inFlightRequests >= maxConcurrentRequests) {
            res.status(503).set("Retry-After", RETRY_AFTER_SECONDS).json({ error: "Too many requests in progress, please try again later." });
            return;
        }

        inFlightRequests++;
        releaseOnce(res, () => { inFlightRequests--; });
        next();
    };
};


/**
 * Builds a middleware limiting the number of requests of a single user handled at the same time by the routes it
 * protects. It completes the global limit: without it, a single user could hold every place of the global limiter
 * with slow requests, and every other user would only get 503 answers. The user is the one given by the authorization
 * middleware, which runs before: every request carries one.
 * @param maxConcurrentRequestsPerUser The number of requests of one user handled at the same time
 * @returns Express middleware answering 429 with a Retry-After header while the user is at the maximum
 */
export const buildUserConcurrencyLimiter = (maxConcurrentRequestsPerUser: number): RequestHandler => {
    const inFlightRequestsByUser = new Map<number, number>();

    return (req: Request, res: Response, next: NextFunction) => {
        const userId: number = req.body.user.id;
        const inFlightRequests = inFlightRequestsByUser.get(userId) ?? 0;
        if (inFlightRequests >= maxConcurrentRequestsPerUser) {
            res.status(429).set("Retry-After", RETRY_AFTER_SECONDS).json({ error: "Too many requests of this user in progress, please try again later." });
            return;
        }

        inFlightRequestsByUser.set(userId, inFlightRequests + 1);
        releaseOnce(res, () => { releaseUserPlace(inFlightRequestsByUser, userId); });
        next();
    };
};


/**
 * Frees a place of a user. A user without any request in progress is forgotten: the map only holds the users
 * whose requests are being handled.
 * @param inFlightRequestsByUser The number of requests in progress of each user
 * @param userId The user whose request ended
 */
function releaseUserPlace(inFlightRequestsByUser: Map<number, number>, userId: number) {
    const remainingRequests = (inFlightRequestsByUser.get(userId) ?? 1) - 1;
    if (remainingRequests <= 0) {
        inFlightRequestsByUser.delete(userId);
        return;
    }

    inFlightRequestsByUser.set(userId, remainingRequests);
}


/**
 * Calls release when the response is finished or when its connection is closed, whichever comes first, and only once:
 * Node emits both events for a response that was sent, and only "close" for a client that left before the answer.
 * @param res The response to watch
 * @param release The function freeing the place of the request
 */
function releaseOnce(res: Response, release: () => void) {
    let released = false;

    const releaseIfStillHeld = () => {
        if (released) return;

        released = true;
        release();
    };

    res.once("finish", releaseIfStillHeld);
    res.once("close", releaseIfStillHeld);
}


/**
 * Concurrency limiter of the streams of music files (GET /streams/:fingerprint). A stream only holds a small buffer
 * of its file in memory: the streams have many places, and never wait for the uploads, which have their own.
 *
 * @module middlewares/streamConcurrencyLimiter
 */
export const streamConcurrencyLimiter = buildConcurrencyLimiter(AppConfig.max_concurrent_streams);


/**
 * Concurrency limiter of the streams for each user, placed before the global one: a user at the maximum
 * never takes a place of the other users. A browser asks several ranges of a file at once: the limit leaves room for it.
 *
 * @module middlewares/userStreamConcurrencyLimiter
 */
export const userStreamConcurrencyLimiter = buildUserConcurrencyLimiter(AppConfig.max_concurrent_streams_per_user);


/**
 * Concurrency limiter of the uploads of music files (PUT /tracks/:fingerprint/file). An upload writes its file on the
 * disk, then reads its tags: the uploads have few places, so that they never slow down the streams.
 *
 * @module middlewares/uploadConcurrencyLimiter
 */
export const uploadConcurrencyLimiter = buildConcurrencyLimiter(AppConfig.max_concurrent_uploads);


/**
 * Concurrency limiter of the uploads for each user, placed before the global one: a user at the maximum
 * never takes a place of the other users. A device sending its whole library must not hold every place.
 *
 * @module middlewares/userUploadConcurrencyLimiter
 */
export const userUploadConcurrencyLimiter = buildUserConcurrencyLimiter(AppConfig.max_concurrent_uploads_per_user);
