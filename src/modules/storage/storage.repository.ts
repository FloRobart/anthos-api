import { AppError } from "../../core/models/AppError.model";
import { Database, QueryExecutor } from "../../core/models/Database.model";
import { StorageDeletion, StorageUsageRow } from "./storage.types";



/* Tables holding the rows of a user */
type UserTable = "tracks" | "playlists" | "playlist_entries";



/*========*/
/* SELECT */
/*========*/
/**
 * Weigh the music files of a user, and count the tracks of the library.
 * @param userId The ID of the user.
 * @returns The bytes of the music files the server holds, the tracks of the library and the tracks whose file it holds.
 * @throws AppError if there is an issue weighing the files.
 */
export async function selectStorageUsage(userId: number): Promise<StorageUsageRow> {
    try {
        const query = `
            SELECT COALESCE(SUM(file_size) FILTER (WHERE is_uploaded), 0) AS used_bytes,
                   COUNT(*) FILTER (WHERE NOT is_deleted) AS track_count,
                   COUNT(*) FILTER (WHERE is_uploaded) AS uploaded_track_count
            FROM tracks
            WHERE user_id = $1;`;
        const values = [userId];

        const rows = await Database.execute<StorageUsageRow>({ text: query, values });
        return rows[0];
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to weigh the music files of the user", 500);
    }
}


/*========*/
/* DELETE */
/*========*/
/**
 * Delete every row of a user: the tracks of the playlists first, then the playlists, then the tracks.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param userId The ID of the user.
 * @returns The number of rows deleted from each table.
 * @throws AppError if there is an issue deleting the rows.
 */
export async function deleteRowsOfUser(execute: QueryExecutor, userId: number): Promise<StorageDeletion> {
    try {
        const deletedEntries = await deleteRowsOfTable(execute, "playlist_entries", userId);
        const deletedPlaylists = await deleteRowsOfTable(execute, "playlists", userId);
        const deletedTracks = await deleteRowsOfTable(execute, "tracks", userId);

        return { tracks: deletedTracks, playlists: deletedPlaylists, playlist_entries: deletedEntries };
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to delete the data of the user", 500);
    }
}



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Delete every row of a user from a table.
 * @param execute The executor of the transaction, which holds the lock of the user.
 * @param table The table: one of the tables of the API, never a value sent by a client.
 * @param userId The ID of the user.
 * @returns The number of rows deleted.
 */
async function deleteRowsOfTable(execute: QueryExecutor, table: UserTable, userId: number): Promise<number> {
    const query = `WITH deleted_rows AS (DELETE FROM ${table} WHERE user_id = $1 RETURNING 1) SELECT COUNT(*) AS deleted_count FROM deleted_rows;`;
    const values = [userId];

    const rows = await execute<{ deleted_count: string }>({ text: query, values });

    /* PostgreSQL counts into a BIGINT, which the driver returns as a string */
    return Number(rows[0].deleted_count);
}
