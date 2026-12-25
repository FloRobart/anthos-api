import { z } from "zod";
import { isSupportedAudioExtension, readFileExtension } from "../../core/utils/audio_formats";



/* Bounds of the frequency of a track in the random playback: each + multiplies its chance by 1.25, each - divides it.
   The bounds keep any track from never playing, or from playing all the time. The database has the same ones */
export const WEIGHT_LEVEL_MIN = -10;
export const WEIGHT_LEVEL_MAX = 20;

/* Longest name of a music file, extension included */
const FILE_NAME_MAX_LENGTH = 255;

/* Characters a file name never holds: the separators of the folders, and the control characters */
const FORBIDDEN_FILE_NAME_CHARACTERS_PATTERN = /[\/\\\p{Cc}]/u;



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Reads a header as UTF-8. Node reads the bytes of a header as Latin-1, while a client sends the name of
 * a file in UTF-8: its accents and its other scripts would otherwise be read as garbled text.
 * A header whose bytes are not UTF-8 is kept as Node read it.
 * @param value The header as Node read it, or anything else
 * @returns The header as UTF-8, or the value untouched
 */
function decodeUtf8Header(value: unknown): unknown {
    if (typeof value !== "string") return value;

    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(value, "latin1"));
    } catch (error) {
        return value;
    }
}



/*========*/
/* COMMON */
/*========*/
/* Fingerprint of a music file: SHA-256 in lower case hexadecimal (see the README of anthos-database) */
export const FingerprintSchema = z.string().regex(/^[0-9a-f]{64}$/);

/* Version of the synchronisation of a row. PostgreSQL gives a BIGINT as a string, a number holds it exactly */
export const SyncVersionSchema = z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/* Name of a music file, as the device or the browser knows it: its extension tells its format */
const FileNameSchema = z.string()
    .trim()
    .normalize("NFC")
    .min(1)
    .max(FILE_NAME_MAX_LENGTH)
    .refine((fileName) => !FORBIDDEN_FILE_NAME_CHARACTERS_PATTERN.test(fileName), { message: "Forbidden character" })
    .refine((fileName) => isSupportedAudioExtension(readFileExtension(fileName)), { message: "Unsupported format" });



/*========*/
/* SELECT */
/*========*/
/* A track, as the devices receive it */
export const TracksSchema = z.object({
    fingerprint: FingerprintSchema,

    title: z.string(),
    artist: z.string().nullable(),
    album: z.string().nullable(),
    album_artist: z.string().nullable(),
    genre: z.string().nullable(),
    release_year: z.int().nullable(),
    track_number: z.int().nullable(),
    disc_number: z.int().nullable(),
    duration_ms: z.int().min(0),

    file_size: z.coerce.number().int().min(1),
    mime_type: z.string(),
    file_extension: z.string(),
    is_uploaded: z.boolean(),
    has_cover: z.boolean(),

    weight_level: z.int().min(WEIGHT_LEVEL_MIN).max(WEIGHT_LEVEL_MAX),
    weight_changed_at: z.date().nullable(),
    play_count: z.int().min(0),
    last_played_at: z.date().nullable(),
    is_deleted: z.boolean(),
    deletion_changed_at: z.date().nullable(),

    sync_version: SyncVersionSchema,
});



/*========*/
/* UPLOAD */
/*========*/
export const TracksFingerprintParamsSchema = z.object({
    fingerprint: FingerprintSchema,
});

/* Name of the music file sent, in a header because its bytes take the whole body */
export const TracksUploadHeadersSchema = z.object({
    "x-file-name": z.preprocess(decodeUtf8Header, FileNameSchema),
});

/* Upload of a music file, as the controller gives it to the service. Its bytes stay in the request, read by the service */
export const TracksUploadSchema = z.object({
    user_id: z.int().min(1),
    fingerprint: FingerprintSchema,
    file_name: FileNameSchema,
    size_bytes: z.int().min(1),
});

/* Row of a track whose file was received, as the service gives it to the repository. The tags the file does not have
   are null: the values the device declared are kept for them */
export const TracksUploadedRowSchema = TracksSchema.pick({
    fingerprint: true,
    artist: true,
    album: true,
    album_artist: true,
    genre: true,
    release_year: true,
    track_number: true,
    disc_number: true,
    duration_ms: true,
    file_size: true,
    mime_type: true,
    file_extension: true,
}).extend({
    user_id: z.int().min(1),
    /* Title of the tags, null when the file has none */
    title: z.string().nullable(),
    /* Title of a new track whose file has no title: the name of the file, without its extension */
    fallback_title: z.string().min(1),
    cover_mime_type: z.string().nullable(),
});
