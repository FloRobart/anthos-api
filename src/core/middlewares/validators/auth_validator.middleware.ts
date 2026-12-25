import { Request, Response, NextFunction } from "express";
import { createHash } from "node:crypto";
import { AppError } from "../../models/AppError.model";
import { AuthorizationHeaderSchema, UserSafeSchema } from "../../../modules/auth/auth.schema";
import { UserSafe } from "../../../modules/auth/auth.types";
import AppConfig from "../../../config/AppConfig";
import { ExpiringCache } from "../../utils/expiring_cache";
import axios from "axios";
import { ZodError } from "zod";



/* Tokens kept at most in the cache: beyond, the oldest is forgotten, so that its memory stays bounded */
const MAX_CACHED_TOKENS = 10000;

/* Users already validated by the authentication server, by the SHA-256 of their token: the token itself is never
   kept. A token is trusted for AUTH_CACHE_DURATION without asking the authentication server again: a device sends
   many requests a minute (uploads, synchronisations), and the authentication server limits the requests of each IP
   address, which every request of this API shares. A logout reaches this API at most AUTH_CACHE_DURATION later */
const validatedUsersByTokenDigest = new ExpiringCache<UserSafe>(AppConfig.auth_cache_duration, MAX_CACHED_TOKENS);



/**
 * Middleware that validates the 'Authorization' header, then adds the user it belongs to in req.body.user.
 * The user always comes from the authentication server: a user sent in the body by the client is replaced.
 * The validated data (req.body.validatedData) is emptied as well: only the validators of the route fill it,
 * a client cannot prefill it in a JSON body.
 * @throws AppError with status 401 if the header is invalid.
 */
export const authorizationValidator = async (req: Request, _res: Response, next: NextFunction) => {
    try {
        const authHeader = AuthorizationHeaderSchema.parse(req.headers.authorization);
        const token = authHeader.split(" ")[1];

        const user: UserSafe = await getValidatedUser(token);

        req.body = { ...req.body, user, validatedData: {} };
        next();
    } catch (error) {
        next(error instanceof AppError ? error : new AppError("Invalid Authorization header", 401));
    }
};

/**
 * Gets the user a token belongs to: from the cache when the token was validated less than AUTH_CACHE_DURATION ago,
 * otherwise from the authentication server. Only the users the API accepts are kept in the cache: a refused token
 * is asked again at its next use.
 * @param token The authentication token
 * @returns The user the token belongs to
 * @throws AppError if the token or its user is refused
 */
async function getValidatedUser(token: string): Promise<UserSafe> {
    const tokenDigest = createHash("sha256").update(token).digest("hex");
    const cachedUser = validatedUsersByTokenDigest.get(tokenDigest);
    if (cachedUser) return cachedUser;

    const user = await getUserFromAPI(token);
    refuseDisconnectedUser(user);
    refuseUnverifiedEmail(user);

    validatedUsersByTokenDigest.set(tokenDigest, user);
    return user;
}

/**
 * Refuses a user that the authentication server reports as disconnected. The authentication server
 * already refuses the token of a disconnected user: this is a second guard, in case it ever accepts one.
 * @param user The user the authentication server answered
 * @throws AppError with status 401 if the user is disconnected
 */
function refuseDisconnectedUser(user: UserSafe): void {
    if (user.is_connected) return;

    throw new AppError("User is disconnected", 401);
}

/**
 * Refuses a user whose email address was never verified: anybody could create such accounts in numbers, and each
 * one can store its quota of music files (20 GiB by default). The answer is a 401, like for a disconnected user.
 * @param user The user the authentication server answered
 * @throws AppError with status 401 if the email address of the user is not verified
 */
function refuseUnverifiedEmail(user: UserSafe): void {
    if (user.is_verified_email) return;

    throw new AppError("Email address not verified", 401);
}

/**
 * Gets the user from the authentication server.
 * @param token The authentication token
 * @returns The user the token belongs to
 * @throws AppError if the authentication server refuses the token, does not answer in time or answers invalid data
 */
async function getUserFromAPI(token: string): Promise<UserSafe> {
    try {
        const response = await axios.get(AppConfig.auth_app_url + "/users", {
            headers: { Authorization: `Bearer ${token}` },
            timeout: AppConfig.auth_request_timeout,
        });

        if (response.status !== 200) {
            throw new AppError("Invalid user token", response.status);
        }
        return UserSafeSchema.parse(response.data);
    } catch (error: any) {
        if (error instanceof AppError) throw error;
        if (error instanceof ZodError) { throw new AppError("Invalid user data format", 500); }

        /* No answer at all: the authentication server is down or slower than the timeout */
        if (!error?.response) { throw new AppError("Authentication service unavailable", 503); }

        throw new AppError("Error retrieving user information", error.response.status);
    }
}
