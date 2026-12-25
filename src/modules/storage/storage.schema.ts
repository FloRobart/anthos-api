import { z } from "zod";



/* A number counted by PostgreSQL: a COUNT or a SUM of BIGINT, which the driver gives as a string */
const CountedNumberSchema = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);



/*========*/
/* SELECT */
/*========*/
/* What the music files of a user weigh on the server, as the database counts it */
export const StorageUsageRowsSchema = z.object({
    used_bytes: CountedNumberSchema,
    track_count: CountedNumberSchema,
    uploaded_track_count: CountedNumberSchema,
});

/* What the music files of a user weigh on the server, and what they can weigh at most */
export const StorageUsagesSchema = StorageUsageRowsSchema.extend({
    quota_bytes: z.int().min(1),
});



/*========*/
/* DELETE */
/*========*/
/* Rows deleted with the data of a user */
export const StorageDeletionsSchema = z.object({
    tracks: CountedNumberSchema,
    playlists: CountedNumberSchema,
    playlist_entries: CountedNumberSchema,
});
