import rateLimit, { RateLimitRequestHandler } from "express-rate-limit";
import { Request } from "express";
import AppConfig from "../../config/AppConfig";



/**
 * Builds a rate limiter middleware limiting the number of writes of a single user, whatever the IP addresses
 * they come from. It completes the limiter per IP address: the uploads write music files on the disk, and the
 * synchronisations write hundreds of rows at once, so these are the heaviest requests of the API.
 * The user is the one given by the authorization middleware, which runs before: every request carries one.
 * @param limit The number of writes allowed per user in the window
 * @param windowMs The length of the window, in milliseconds
 * @returns Express middleware answering 429 beyond the limit
 */
export const buildUserWriteLimiter = (limit: number, windowMs: number): RateLimitRequestHandler => rateLimit({
    windowMs,
    limit,
    keyGenerator: (req: Request) => String(req.body.user.id),

    // Return JSON response for 429 so clients (like the swagger UI) can handle it cleanly
    handler: (_req, res) => {
        res.status(429).json({ error: "Too many writes, please try again later." });
    },
    // Enable standard rate limit headers and disable legacy ones
    standardHeaders: true,
    legacyHeaders: false,
});


/**
 * Rate limiter of the uploads of music files (PUT /tracks/:fingerprint/file). The first synchronisation of a
 * library sends one upload per track: the limit leaves room for it, while bounding what an account can write.
 *
 * @module middlewares/userUploadLimiter
 */
export const userUploadLimiter = buildUserWriteLimiter(AppConfig.user_upload_limit, AppConfig.user_upload_limit_window);


/**
 * Rate limiter of the changes sent by the devices (POST /sync/changes).
 *
 * @module middlewares/userSyncLimiter
 */
export const userSyncLimiter = buildUserWriteLimiter(AppConfig.user_sync_limit, AppConfig.user_sync_limit_window);
