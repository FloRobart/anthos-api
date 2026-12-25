import express from "express";



/* Largest JSON body: a synchronisation sends at most 500 tracks, 500 playlists and 2000 entries at once */
const JSON_BODY_LIMIT = "2mb";



/**
 * Body parser of the JSON routes. The upload of a music file reads its body itself (see audioUploadValidator).
 * A compressed body is refused (inflate: false): a few kilobytes of gzip could inflate to the whole limit in memory.
 * The error middleware turns the refusal into a 415.
 *
 * @module middlewares/jsonBodyParser
 */
export const jsonBodyParser = express.json({ inflate: false, limit: JSON_BODY_LIMIT });
