import { z } from "zod";
import { FingerprintSchema } from "../tracks/tracks.schema";



/*========*/
/* SELECT */
/*========*/
export const StreamsFingerprintParamsSchema = z.object({
    fingerprint: FingerprintSchema,
});

/* What the server holds of a track whose music file can be sent */
export const StreamableTracksSchema = z.object({
    mime_type: z.string(),
    cover_mime_type: z.string().nullable(),
});

/* A file to send to the client: a music file or a cover */
export const StreamFilesSchema = z.object({
    path: z.string(),
    mime_type: z.string(),
});



/*========*/
/* INSERT */
/*========*/
/* Token opening the music files of a user, until it expires */
export const StreamTokensSchema = z.object({
    token: z.string(),
    expires_at: z.date(),
});
