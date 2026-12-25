import { AppError } from "../../core/models/AppError.model";
import { QueryExecutor } from "../../core/models/Database.model";
import { Track, TrackUploadedRow } from "./tracks.types";



/* Columns of a track as the devices receive it: whether it has a cover, never the type of the cover */
export const TRACK_COLUMNS = `fingerprint, title, artist, album, album_artist, genre, release_year, track_number, disc_number,
    duration_ms, file_size, mime_type, file_extension, is_uploaded, cover_mime_type IS NOT NULL AS has_cover,
    weight_level, weight_changed_at, play_count, last_played_at, is_deleted, deletion_changed_at, sync_version`;



/*========*/
/* SELECT */
/*========*/
/**
 * Sum the size of the music files a user sent, apart from one of them: what the account weighs on the server
 * once this file is stored, without counting it twice when it is sent again.
 * @param execute The executor of the query: the pool, or a transaction holding the lock of the user.
 * @param userId The ID of the user.
 * @param excludedFingerprint The fingerprint of the file being sent.
 * @returns The number of bytes of the other music files of the user, 0 when there is none.
 * @throws AppError if there is an issue weighing the files.
 */
export async function sumOtherUploadedFileSizes(execute: QueryExecutor, userId: number, excludedFingerprint: string): Promise<number> {
    try {
        const query = "SELECT COALESCE(SUM(file_size), 0) AS uploaded_bytes FROM tracks WHERE user_id = $1 AND is_uploaded AND fingerprint <> $2;";
        const values = [userId, excludedFingerprint];

        const rows = await execute<{ uploaded_bytes: string }>({ text: query, values });

        /* PostgreSQL sums BIGINT values into a NUMERIC, which the driver returns as a string */
        return Number(rows[0].uploaded_bytes);
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to weigh the music files of the user", 500);
    }
}

/**
 * Tell whether the server already holds the music file of a track of a user.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @param fingerprint The fingerprint of the track.
 * @returns true if the track exists and its file was received.
 * @throws AppError if there is an issue retrieving the track.
 */
export async function isTrackUploaded(execute: QueryExecutor, userId: number, fingerprint: string): Promise<boolean> {
    try {
        const query = "SELECT is_uploaded FROM tracks WHERE user_id = $1 AND fingerprint = $2;";
        const values = [userId, fingerprint];

        const rows = await execute<{ is_uploaded: boolean }>({ text: query, values });
        return rows[0]?.is_uploaded ?? false;
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to retrieve track", 500);
    }
}


/*========*/
/* UPSERT */
/*========*/
/**
 * Record the music file received for a track of a user: creates the track when no device declared it yet,
 * otherwise completes it. The tags of the file replace the metadata the devices declared, except the tags the file
 * does not have. A deleted track is restored: sending its file is adding it again to the library.
 * The frequency, the plays and the playlists of the track are kept.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param track The track, with the tags of its file.
 * @returns The track, as the devices receive it.
 * @throws AppError if there is an issue recording the track.
 */
export async function upsertUploadedTrack(execute: QueryExecutor, track: TrackUploadedRow): Promise<Track> {
    try {
        const query = `
            INSERT INTO tracks (user_id, fingerprint, title, artist, album, album_artist, genre, release_year,
                                track_number, disc_number, duration_ms, file_size, mime_type, file_extension,
                                is_uploaded, cover_mime_type)
            VALUES ($1, $2, COALESCE($3, $4), $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, TRUE, $16)
            ON CONFLICT (user_id, fingerprint) DO UPDATE SET
                title = COALESCE($3, tracks.title),
                artist = COALESCE(EXCLUDED.artist, tracks.artist),
                album = COALESCE(EXCLUDED.album, tracks.album),
                album_artist = COALESCE(EXCLUDED.album_artist, tracks.album_artist),
                genre = COALESCE(EXCLUDED.genre, tracks.genre),
                release_year = COALESCE(EXCLUDED.release_year, tracks.release_year),
                track_number = COALESCE(EXCLUDED.track_number, tracks.track_number),
                disc_number = COALESCE(EXCLUDED.disc_number, tracks.disc_number),
                duration_ms = EXCLUDED.duration_ms,
                mime_type = EXCLUDED.mime_type,
                file_extension = EXCLUDED.file_extension,
                is_uploaded = TRUE,
                cover_mime_type = EXCLUDED.cover_mime_type,
                is_deleted = FALSE,
                deletion_changed_at = CASE WHEN tracks.is_deleted THEN now() ELSE tracks.deletion_changed_at END
            RETURNING ${TRACK_COLUMNS};`;
        const values = [
            track.user_id, track.fingerprint, track.title, track.fallback_title, track.artist, track.album,
            track.album_artist, track.genre, track.release_year, track.track_number, track.disc_number,
            track.duration_ms, track.file_size, track.mime_type, track.file_extension, track.cover_mime_type,
        ];

        const rows = await execute<Track>({ text: query, values });
        if (rows.length === 0) { throw new AppError("No track recorded", 500); }

        return rows[0];
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to record track", 500);
    }
}
