import { z } from "zod";
import { isSupportedAudioExtension } from "../../core/utils/audio_formats";
import { FingerprintSchema, SyncVersionSchema, TracksSchema, WEIGHT_LEVEL_MAX, WEIGHT_LEVEL_MIN } from "../tracks/tracks.schema";



/* Id of the favourites of every user: the same playlist on every device, which can never be deleted */
export const FAVORITES_PLAYLIST_ID = "00000000-0000-4000-8000-000000000001";

/* Rows a device sends at most in one synchronisation: it sends the rest in the next ones */
const MAX_TRACK_CHANGES = 500;
const MAX_PLAYLIST_CHANGES = 500;
const MAX_PLAYLIST_ENTRY_CHANGES = 2000;

/* Rows a device receives in one page of changes, by default and at most */
const DEFAULT_CHANGES_PAGE_SIZE = 1000;
const MAX_CHANGES_PAGE_SIZE = 2000;

/* Longest texts: the size of the columns of the database */
const LONG_TEXT_MAX_LENGTH = 500;
const GENRE_MAX_LENGTH = 200;
const PLAYLIST_NAME_MAX_LENGTH = 200;

/* Largest values of the numeric columns: a SMALLINT, an INTEGER, and the latest year of a calendar */
const SMALL_INTEGER_MAX = 32767;
const INTEGER_MAX = 2147483647;
const RELEASE_YEAR_MAX = 9999;

/* Plays a device can report for a track in one synchronisation */
const MAX_PLAY_COUNT_DELTA = 1000000;



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Builds the schema of a text of the tags, as a device read it: without surrounding spaces, and cut to the size of
 * its column rather than refused, so that a single long tag never blocks a whole synchronisation. A blank text is null.
 * @param maxLength The longest text kept
 * @returns The schema of the text
 */
function buildTagTextSchema(maxLength: number) {
    return z.string()
        .transform((text) => text.trim().slice(0, maxLength).trim() || null)
        .nullable()
        .default(null);
}

/**
 * Builds the schema of a required text: without surrounding spaces, cut to the size of its column, never blank.
 * @param maxLength The longest text kept
 * @returns The schema of the text
 */
function buildRequiredTextSchema(maxLength: number) {
    return z.string()
        .transform((text) => text.trim().slice(0, maxLength).trim())
        .pipe(z.string().min(1));
}

/* Time of a change on a device, with its offset: the devices of a user may live in different time zones */
const ChangeTimeSchema = z.iso.datetime({ offset: true }).transform((time) => new Date(time));



/*========*/
/* SELECT */
/*========*/
/* Page of changes asked by a device: the rows written after the version it last received */
export const SyncChangesQuerySchema = z.object({
    since: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
    limit: z.coerce.number().int().min(1).max(MAX_CHANGES_PAGE_SIZE).default(DEFAULT_CHANGES_PAGE_SIZE),
});

/* A playlist, as the devices receive it */
export const SyncPlaylistsSchema = z.object({
    id: z.uuid(),
    name: z.string(),
    is_favorites: z.boolean(),
    modified_at: z.date(),
    is_deleted: z.boolean(),
    sync_version: SyncVersionSchema,
});

/* A track of a playlist, as the devices receive it */
export const SyncPlaylistEntriesSchema = z.object({
    playlist_id: z.uuid(),
    track_fingerprint: FingerprintSchema,
    sort_position: z.number(),
    modified_at: z.date(),
    is_deleted: z.boolean(),
    sync_version: SyncVersionSchema,
});

/* The rows of a page of changes, before the page is cut */
export const SyncChangedRowsSchema = z.object({
    tracks: TracksSchema.array(),
    playlists: SyncPlaylistsSchema.array(),
    playlist_entries: SyncPlaylistEntriesSchema.array(),
});

/* A page of changes: the rows, and the version to give back as "since" to get the next page */
export const SyncChangesSchema = SyncChangedRowsSchema.extend({
    cursor: z.int().min(0),
    has_more: z.boolean(),
});



/*========*/
/* INSERT */
/*========*/
/* Fields of a track changed on a device. Its metadata only counts when the server does not know the track yet: the
   tags of its file replace it once the file is received. The frequency and the deletion come with the time of their
   change on the device, the latest change winning. The plays are the ones counted since the last synchronisation,
   which add up */
const SyncTrackChangeFieldsSchema = z.object({
    fingerprint: FingerprintSchema,

    title: buildRequiredTextSchema(LONG_TEXT_MAX_LENGTH),
    artist: buildTagTextSchema(LONG_TEXT_MAX_LENGTH),
    album: buildTagTextSchema(LONG_TEXT_MAX_LENGTH),
    album_artist: buildTagTextSchema(LONG_TEXT_MAX_LENGTH),
    genre: buildTagTextSchema(GENRE_MAX_LENGTH),
    release_year: z.int().min(1).max(RELEASE_YEAR_MAX).nullable().default(null),
    track_number: z.int().min(1).max(SMALL_INTEGER_MAX).nullable().default(null),
    disc_number: z.int().min(1).max(SMALL_INTEGER_MAX).nullable().default(null),
    duration_ms: z.int().min(0).max(INTEGER_MAX),

    file_size: z.int().min(1).max(Number.MAX_SAFE_INTEGER),
    file_extension: z.string().toLowerCase().refine(isSupportedAudioExtension, { message: "Unsupported format" }),

    weight_level: z.int().min(WEIGHT_LEVEL_MIN).max(WEIGHT_LEVEL_MAX).optional(),
    weight_changed_at: ChangeTimeSchema.optional(),
    play_count_delta: z.int().min(0).max(MAX_PLAY_COUNT_DELTA).default(0),
    last_played_at: ChangeTimeSchema.optional(),
    is_deleted: z.boolean().optional(),
    deletion_changed_at: ChangeTimeSchema.optional(),
});

/* A track changed on a device: a change of frequency or of deletion always comes with its time */
export const SyncTrackChangesSchema = SyncTrackChangeFieldsSchema
    .refine((change) => (change.weight_level === undefined) === (change.weight_changed_at === undefined), {
        message: "weight_level and weight_changed_at go together",
    })
    .refine((change) => (change.is_deleted === undefined) === (change.deletion_changed_at === undefined), {
        message: "is_deleted and deletion_changed_at go together",
    });

/* A playlist created, renamed or deleted on a device, the latest change winning */
export const SyncPlaylistChangesSchema = z.object({
    id: z.uuid(),
    name: buildRequiredTextSchema(PLAYLIST_NAME_MAX_LENGTH),
    modified_at: ChangeTimeSchema,
    is_deleted: z.boolean(),
});

/* A track added to a playlist, moved in it or removed from it on a device, the latest change winning */
export const SyncPlaylistEntryChangesSchema = z.object({
    playlist_id: z.uuid(),
    track_fingerprint: FingerprintSchema,
    sort_position: z.number(),
    modified_at: ChangeTimeSchema,
    is_deleted: z.boolean(),
});

/* Changes sent by a device: every row it changed since its last synchronisation, up to the limits of a request */
export const SyncChangesBodySchema = z.object({
    tracks: SyncTrackChangesSchema.array().max(MAX_TRACK_CHANGES).default([]),
    playlists: SyncPlaylistChangesSchema.array().max(MAX_PLAYLIST_CHANGES).default([]),
    playlist_entries: SyncPlaylistEntryChangesSchema.array().max(MAX_PLAYLIST_ENTRY_CHANGES).default([]),
});

/* A track changed on a device, as the service gives it to the repository: with the type of its file */
export const SyncTrackChangeRowsSchema = SyncTrackChangeFieldsSchema.extend({
    mime_type: z.string(),
});

/* Number of rows each table took from the changes of a device: a change older than the row it targets is skipped */
export const SyncAppliedChangesSchema = z.object({
    tracks: z.int().min(0),
    playlists: z.int().min(0),
    playlist_entries: z.int().min(0),
});
