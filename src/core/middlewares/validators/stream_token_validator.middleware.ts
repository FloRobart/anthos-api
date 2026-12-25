import { Request, Response, NextFunction } from "express";
import AppConfig from "../../../config/AppConfig";
import { AppError } from "../../models/AppError.model";
import { readStreamTokenUserId } from "../../utils/stream_token";



/**
 * Middleware that validates the stream token of the query string (?token=...), then adds the user it opens the
 * music files of in req.body.user. It replaces the authorization middleware on the streams: a browser cannot add
 * an Authorization header to the request of an audio element. The token is checked with the signing key of the
 * API alone, without asking the authentication server: a stream asks for a file many times, by ranges.
 * The body is replaced: a stream has no body, and only the validators of the route fill the validated data.
 * @throws AppError with status 401 if the token is missing, forged or expired.
 */
export const streamTokenValidator = (req: Request, _res: Response, next: NextFunction) => {
    const token: unknown = req.query.token;
    const userId = typeof token === "string" ? readStreamTokenUserId(token, AppConfig.stream_signing_key) : null;

    if (userId === null) {
        next(new AppError("Invalid stream token", 401));
        return;
    }

    req.body = { user: { id: userId }, validatedData: {} };
    next();
};
