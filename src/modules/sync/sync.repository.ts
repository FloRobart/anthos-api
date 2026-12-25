import { AppError } from "../../core/models/AppError.model";
import { QueryExecutor } from "../../core/models/Database.model";
import { TRACK_COLUMNS } from "../tracks/tracks.repository";
import { Track } from "../tracks/tracks.types";
import { SyncPlaylist, SyncPlaylistChange, SyncPlaylistEntry, SyncPlaylistEntryChange, SyncTrackChangeRow } from "./sync.types";



/* Rows of a page of changes: the rows of the user written after the version the device last received, in the order
   of their versions. A device that received nothing yet (since = 0) does not need the deleted rows */
const CHANGED_ROWS_CONDITION = "user_id = $1 AND sync_version > $2 AND ($2 > 0 OR NOT is_deleted) ORDER BY sync_version LIMIT $3";

const PLAYLIST_COLUMNS = "id, name, is_favorites, modified_at, is_deleted, sync_version";
const PLAYLIST_ENTRY_COLUMNS = "playlist_id, track_fingerprint, sort_position, modified_at, is_deleted, sync_version";

/* Time of the favourites the server creates itself: any change of a device is more recent */
const FAVORITES_CREATION_TIME = "epoch";



/*========*/
/* SELECT */
/*========*/
/**
 * Get the tracks of a user written after a version.
 * @param execute The executor of the transaction reading the whole page from one snapshot.
 * @param userId The ID of the user.
 * @param since The last version the device received, 0 for none.
 * @param limit The number of rows to read at most.
 * @returns The tracks, in the order of their versions.
 * @throws AppError if there is an issue retrieving the tracks.
 */
export async function selectTrackChanges(execute: QueryExecutor, userId: number, since: number, limit: number): Promise<Track[]> {
    try {
        const query = `SELECT ${TRACK_COLUMNS} FROM tracks WHERE ${CHANGED_ROWS_CONDITION};`;
        const values = [userId, since, limit];

        return await execute<Track>({ text: query, values });
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to retrieve the changes of the tracks", 500);
    }
}

/**
 * Get the playlists of a user written after a version.
 * @param execute The executor of the transaction reading the whole page from one snapshot.
 * @param userId The ID of the user.
 * @param since The last version the device received, 0 for none.
 * @param limit The number of rows to read at most.
 * @returns The playlists, in the order of their versions.
 * @throws AppError if there is an issue retrieving the playlists.
 */
export async function selectPlaylistChanges(execute: QueryExecutor, userId: number, since: number, limit: number): Promise<SyncPlaylist[]> {
    try {
        const query = `SELECT ${PLAYLIST_COLUMNS} FROM playlists WHERE ${CHANGED_ROWS_CONDITION};`;
        const values = [userId, since, limit];

        return await execute<SyncPlaylist>({ text: query, values });
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to retrieve the changes of the playlists", 500);
    }
}

/**
 * Get the tracks of the playlists of a user written after a version.
 * @param execute The executor of the transaction reading the whole page from one snapshot.
 * @param userId The ID of the user.
 * @param since The last version the device received, 0 for none.
 * @param limit The number of rows to read at most.
 * @returns The entries of the playlists, in the order of their versions.
 * @throws AppError if there is an issue retrieving the entries.
 */
export async function selectPlaylistEntryChanges(execute: QueryExecutor, userId: number, since: number, limit: number): Promise<SyncPlaylistEntry[]> {
    try {
        const query = `SELECT ${PLAYLIST_ENTRY_COLUMNS} FROM playlist_entries WHERE ${CHANGED_ROWS_CONDITION};`;
        const values = [userId, since, limit];

        return await execute<SyncPlaylistEntry>({ text: query, values });
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to retrieve the changes of the playlists", 500);
    }
}


/*========*/
/* UPSERT */
/*========*/
/**
 * Create the favourites of a user, unless they exist: every entry of the favourites needs its playlist, even when
 * no device sent the playlist itself yet.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @param favoritesId The id of the favourites.
 * @param favoritesName The name of the favourites.
 * @throws AppError if there is an issue creating the favourites.
 */
export async function insertFavoritesPlaylist(execute: QueryExecutor, userId: number, favoritesId: string, favoritesName: string): Promise<void> {
    try {
        const query = "INSERT INTO playlists (user_id, id, name, modified_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, id) DO NOTHING;";
        const values = [userId, favoritesId, favoritesName, FAVORITES_CREATION_TIME];

        await execute({ text: query, values });
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to create the favourites", 500);
    }
}

/**
 * Apply the changes of tracks sent by a device, all in one query.
 * A track the server does not know is created with the metadata of the device. For a known track:
 * - its metadata does not change: only the tags of its file replace it;
 * - its frequency and its deletion take the value of the device when the device changed them later than the server
 *   saw, whatever the order of the synchronisations;
 * - the plays of the device add up, and the time of the last play is the latest one.
 * A change that changes nothing is skipped: the row keeps its version, and no device downloads it again.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @param trackChanges The changes, at most one per fingerprint.
 * @returns The number of tracks created or changed.
 * @throws AppError if there is an issue writing the tracks.
 */
export async function upsertTrackChanges(execute: QueryExecutor, userId: number, trackChanges: SyncTrackChangeRow[]): Promise<number> {
    if (trackChanges.length === 0) return 0;

    try {
        const query = `
            INSERT INTO tracks (user_id, fingerprint, title, artist, album, album_artist, genre, release_year,
                                track_number, disc_number, duration_ms, file_size, mime_type, file_extension,
                                weight_level, weight_changed_at, play_count, last_played_at, is_deleted, deletion_changed_at)
            SELECT $1, change.fingerprint, change.title, change.artist, change.album, change.album_artist, change.genre,
                   change.release_year, change.track_number, change.disc_number, change.duration_ms, change.file_size,
                   change.mime_type, change.file_extension, COALESCE(change.weight_level, 0), change.weight_changed_at,
                   change.play_count_delta, change.last_played_at, COALESCE(change.is_deleted, FALSE), change.deletion_changed_at
            FROM jsonb_to_recordset($2::jsonb) AS change(
                fingerprint TEXT, title TEXT, artist TEXT, album TEXT, album_artist TEXT, genre TEXT,
                release_year SMALLINT, track_number SMALLINT, disc_number SMALLINT, duration_ms INTEGER,
                file_size BIGINT, mime_type TEXT, file_extension TEXT, weight_level SMALLINT,
                weight_changed_at TIMESTAMPTZ, play_count_delta INTEGER, last_played_at TIMESTAMPTZ,
                is_deleted BOOLEAN, deletion_changed_at TIMESTAMPTZ)
            ON CONFLICT (user_id, fingerprint) DO UPDATE SET
                weight_level = CASE WHEN EXCLUDED.weight_changed_at > COALESCE(tracks.weight_changed_at, '-infinity')
                                    THEN EXCLUDED.weight_level ELSE tracks.weight_level END,
                weight_changed_at = GREATEST(tracks.weight_changed_at, EXCLUDED.weight_changed_at),
                play_count = tracks.play_count + EXCLUDED.play_count,
                last_played_at = GREATEST(tracks.last_played_at, EXCLUDED.last_played_at),
                is_deleted = CASE WHEN EXCLUDED.deletion_changed_at > COALESCE(tracks.deletion_changed_at, '-infinity')
                                  THEN EXCLUDED.is_deleted ELSE tracks.is_deleted END,
                deletion_changed_at = GREATEST(tracks.deletion_changed_at, EXCLUDED.deletion_changed_at)
            WHERE EXCLUDED.weight_changed_at > COALESCE(tracks.weight_changed_at, '-infinity')
               OR EXCLUDED.play_count > 0
               OR EXCLUDED.last_played_at > COALESCE(tracks.last_played_at, '-infinity')
               OR EXCLUDED.deletion_changed_at > COALESCE(tracks.deletion_changed_at, '-infinity')
            RETURNING fingerprint;`;
        const values = [userId, JSON.stringify(trackChanges)];

        const rows = await execute<{ fingerprint: string }>({ text: query, values });
        return rows.length;
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to write the changes of the tracks", 500);
    }
}

/**
 * Forget the music files of the deleted tracks of a user, which the server holds no more.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @returns The fingerprints of the tracks whose files must be deleted from the storage.
 * @throws AppError if there is an issue writing the tracks.
 */
export async function releaseFilesOfDeletedTracks(execute: QueryExecutor, userId: number): Promise<string[]> {
    try {
        const query = "UPDATE tracks SET is_uploaded = FALSE, cover_mime_type = NULL WHERE user_id = $1 AND is_deleted AND is_uploaded RETURNING fingerprint;";
        const values = [userId];

        const rows = await execute<{ fingerprint: string }>({ text: query, values });
        return rows.map((row) => row.fingerprint);
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to release the files of the deleted tracks", 500);
    }
}

/**
 * Apply the changes of playlists sent by a device, all in one query: a playlist the server does not know is created,
 * a known one takes the change when the device made it later than the last change the server saw.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @param playlistChanges The changes, at most one per playlist.
 * @returns The number of playlists created or changed.
 * @throws AppError if there is an issue writing the playlists.
 */
export async function upsertPlaylistChanges(execute: QueryExecutor, userId: number, playlistChanges: SyncPlaylistChange[]): Promise<number> {
    if (playlistChanges.length === 0) return 0;

    try {
        const query = `
            INSERT INTO playlists (user_id, id, name, modified_at, is_deleted)
            SELECT $1, change.id, change.name, change.modified_at, change.is_deleted
            FROM jsonb_to_recordset($2::jsonb) AS change(id UUID, name TEXT, modified_at TIMESTAMPTZ, is_deleted BOOLEAN)
            ON CONFLICT (user_id, id) DO UPDATE SET
                name = EXCLUDED.name,
                modified_at = EXCLUDED.modified_at,
                is_deleted = EXCLUDED.is_deleted
            WHERE EXCLUDED.modified_at > playlists.modified_at
            RETURNING id;`;
        const values = [userId, JSON.stringify(playlistChanges)];

        const rows = await execute<{ id: string }>({ text: query, values });
        return rows.length;
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to write the changes of the playlists", 500);
    }
}

/**
 * Apply the changes of the tracks of playlists sent by a device, all in one query, like the playlists themselves.
 * An entry of a playlist the server does not know is skipped: the device sends its playlist with it.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @param entryChanges The changes, at most one per track of a playlist.
 * @returns The number of entries created or changed.
 * @throws AppError if there is an issue writing the entries.
 */
export async function upsertPlaylistEntryChanges(execute: QueryExecutor, userId: number, entryChanges: SyncPlaylistEntryChange[]): Promise<number> {
    if (entryChanges.length === 0) return 0;

    try {
        const query = `
            INSERT INTO playlist_entries (user_id, playlist_id, track_fingerprint, sort_position, modified_at, is_deleted)
            SELECT $1, change.playlist_id, change.track_fingerprint, change.sort_position, change.modified_at, change.is_deleted
            FROM jsonb_to_recordset($2::jsonb) AS change(
                playlist_id UUID, track_fingerprint TEXT, sort_position DOUBLE PRECISION, modified_at TIMESTAMPTZ, is_deleted BOOLEAN)
            WHERE EXISTS (SELECT 1 FROM playlists WHERE playlists.user_id = $1 AND playlists.id = change.playlist_id)
            ON CONFLICT (user_id, playlist_id, track_fingerprint) DO UPDATE SET
                sort_position = EXCLUDED.sort_position,
                modified_at = EXCLUDED.modified_at,
                is_deleted = EXCLUDED.is_deleted
            WHERE EXCLUDED.modified_at > playlist_entries.modified_at
            RETURNING playlist_id;`;
        const values = [userId, JSON.stringify(entryChanges)];

        const rows = await execute<{ playlist_id: string }>({ text: query, values });
        return rows.length;
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to write the changes of the playlists", 500);
    }
}
