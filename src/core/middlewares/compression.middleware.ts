import compression from "compression";
import { Request, Response } from "express";



/* The streams send music files and covers, already compressed, by ranges of bytes: compressing them again
   would cost time for nothing, and would break the ranges */
const STREAMS_PATH_PREFIX = "/streams/";



/**
 * Compresses the JSON answers the client accepts compressed (gzip, deflate). A synchronisation of a whole library
 * weighs several megabytes of JSON, and about ten times less once compressed: the first synchronisation of a
 * device on a mobile network gets that much faster. The answers under 1 KiB are sent as they are.
 *
 * @module middlewares/responseCompression
 */
export const responseCompression = compression({
    filter: (req: Request, res: Response) => !req.path.startsWith(STREAMS_PATH_PREFIX) && compression.filter(req, res),
});
