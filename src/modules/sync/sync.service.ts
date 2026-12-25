import { ZodError } from 'zod';
import { AppError } from '../../core/models/AppError.model';
import { Database, QueryExecutor } from '../../core/models/Database.model';
import { getAudioMimeType } from '../../core/utils/audio_formats';
import { deleteTrackFiles } from '../../core/utils/track_storage';
import * as SyncRepository from './sync.repository';
import { FAVORITES_PLAYLIST_ID, SyncAppliedChangesSchema, SyncChangedRowsSchema } from './sync.schema';
import {
    SyncAppliedChanges,
    SyncChangedRows,
    SyncChanges,
    SyncChangesBody,
    SyncChangesQuery,
    SyncPlaylistChange,
    SyncPlaylistEntryChange,
    SyncTrackChange,
    SyncTrackChangeRow,
} from './sync.types';



/* Name of the favourites the server creates itself, before any device sent them */
const FAVORITES_PLAYLIST_NAME = "Favoris";



/*========*/
/* SELECT */
/*========*/
/**
 * Get a page of the changes of a user: the tracks, playlists and tracks of playlists written after the version the
 * device last received, in the order of their versions, at most `limit` rows in all.
 * The three tables are read from one snapshot of the database, and the page stops at a version below which no row
 * is left out: a device giving back the cursor as "since" gets the next page, and never misses a row.
 * @param userId The ID of the user.
 * @param query The last version the device received (since), and the size of the page (limit).
 * @returns The rows of the page, the cursor to give back, and whether more rows follow.
 * @throws AppError if there is an issue retrieving the changes.
 */
export async function selectChanges(userId: number, query: SyncChangesQuery): Promise<SyncChanges> {
    /* One more row than the page holds is read from each table: it tells whether rows follow the page */
    const rowsPerTable = query.limit + 1;

    try {
        const changedRows = await Database.snapshot(async (execute) => ({
            tracks: await SyncRepository.selectTrackChanges(execute, userId, query.since, rowsPerTable),
            playlists: await SyncRepository.selectPlaylistChanges(execute, userId, query.since, rowsPerTable),
            playlist_entries: await SyncRepository.selectPlaylistEntryChanges(execute, userId, query.since, rowsPerTable),
        }));

        return cutChangesPage(SyncChangedRowsSchema.parse(changedRows), query);
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse changes", 500) : error;
    }
}


/*========*/
/* UPSERT */
/*========*/
/**
 * Apply the changes sent by a device, all in one transaction holding the lock of the user: either every change is
 * applied, or none, and the device sends them again.
 * The times of the changes are taken back to the time of the server when they lie in the future: a device whose
 * clock runs ahead would otherwise win every conflict for as long as its clock is wrong.
 * The music files of the tracks deleted are deleted from the storage.
 * @param userId The ID of the user.
 * @param changes The changes of tracks, playlists and tracks of playlists.
 * @returns The number of rows each table took: a change older than the row it targets is skipped.
 * @throws AppError if there is an issue applying the changes.
 */
export async function applyChanges(userId: number, changes: SyncChangesBody): Promise<SyncAppliedChanges> {
    const now = new Date();
    const trackChanges = buildTrackChangeRows(changes.tracks, now);
    const playlistChanges = buildPlaylistChanges(changes.playlists, now);
    const entryChanges = buildPlaylistEntryChanges(changes.playlist_entries, now);

    try {
        const appliedChanges = await Database.userTransaction(userId, (execute) => {
            return applyChangesInTransaction(execute, userId, trackChanges, playlistChanges, entryChanges);
        });

        return SyncAppliedChangesSchema.parse(appliedChanges);
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse applied changes (changes applied successfully)", 500) : error;
    }
}



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Cut a page of changes at `limit` rows. Each table was read up to `limit` + 1 rows: when they hold no more than
 * `limit` rows in all, every table was read to its end, and the page holds them all. Otherwise the page stops at the
 * `limit`-th smallest version, and keeps the rows up to it: a table read to its limit only left out versions above its
 * last row, which lies above this one.
 * @param changedRows The rows read from each table, in the order of their versions.
 * @param query The last version the device received, and the size of the page.
 * @returns The page, with its cursor.
 */
function cutChangesPage(changedRows: SyncChangedRows, query: SyncChangesQuery): SyncChanges {
    const sortedVersions = [...changedRows.tracks, ...changedRows.playlists, ...changedRows.playlist_entries]
        .map((row) => row.sync_version)
        .sort((first, second) => first - second);

    if (sortedVersions.length <= query.limit) {
        const lastVersion = sortedVersions[sortedVersions.length - 1];
        return { ...changedRows, cursor: lastVersion ?? query.since, has_more: false };
    }

    const cursor = sortedVersions[query.limit - 1];
    const isInPage = (row: { sync_version: number }) => row.sync_version <= cursor;

    return {
        tracks: changedRows.tracks.filter(isInPage),
        playlists: changedRows.playlists.filter(isInPage),
        playlist_entries: changedRows.playlist_entries.filter(isInPage),
        cursor,
        has_more: true,
    };
}

/**
 * Apply the changes of a device in the transaction holding the lock of the user. The playlists are written before
 * their tracks: a playlist created on a device arrives with its tracks, in the same synchronisation.
 * @param execute The executor of the transaction.
 * @param userId The ID of the user.
 * @param trackChanges The changes of tracks, at most one per track.
 * @param playlistChanges The changes of playlists, at most one per playlist.
 * @param entryChanges The changes of tracks of playlists, at most one per track of a playlist.
 * @returns The number of rows each table took.
 */
async function applyChangesInTransaction(
    execute: QueryExecutor,
    userId: number,
    trackChanges: SyncTrackChangeRow[],
    playlistChanges: SyncPlaylistChange[],
    entryChanges: SyncPlaylistEntryChange[],
): Promise<SyncAppliedChanges> {
    await SyncRepository.insertFavoritesPlaylist(execute, userId, FAVORITES_PLAYLIST_ID, FAVORITES_PLAYLIST_NAME);

    const appliedTracks = await SyncRepository.upsertTrackChanges(execute, userId, trackChanges);
    if (trackChanges.some((change) => change.is_deleted)) await deleteFilesOfDeletedTracks(execute, userId);

    const appliedPlaylists = await SyncRepository.upsertPlaylistChanges(execute, userId, playlistChanges);
    const appliedEntries = await SyncRepository.upsertPlaylistEntryChanges(execute, userId, entryChanges);

    return { tracks: appliedTracks, playlists: appliedPlaylists, playlist_entries: appliedEntries };
}

/**
 * Delete from the storage the music files of the deleted tracks of a user, in the transaction: when it fails after
 * the files are deleted, the device sends its changes again, which deletes the rest. A file already deleted is ignored.
 * @param execute The executor of the transaction.
 * @param userId The ID of the user.
 */
async function deleteFilesOfDeletedTracks(execute: QueryExecutor, userId: number): Promise<void> {
    const releasedFingerprints = await SyncRepository.releaseFilesOfDeletedTracks(execute, userId);

    await Promise.all(releasedFingerprints.map((fingerprint) => deleteTrackFiles(userId, fingerprint)));
}

/**
 * Prepare the changes of tracks of a device for the database: one change per track, the type of its file, and times
 * that do not lie in the future.
 * @param trackChanges The changes of tracks, as the device sent them.
 * @param now The time of the server.
 * @returns The changes to write.
 */
function buildTrackChangeRows(trackChanges: SyncTrackChange[], now: Date): SyncTrackChangeRow[] {
    return keepLastChangePerKey(trackChanges, (change) => change.fingerprint).map((change) => ({
        ...change,
        mime_type: getAudioMimeType(change.file_extension),
        weight_changed_at: change.weight_changed_at && takeBackToNow(change.weight_changed_at, now),
        last_played_at: change.last_played_at && takeBackToNow(change.last_played_at, now),
        deletion_changed_at: change.deletion_changed_at && takeBackToNow(change.deletion_changed_at, now),
    }));
}

/**
 * Prepare the changes of playlists of a device for the database: one change per playlist, times that do not lie in
 * the future, and favourites that are never deleted (the database refuses it, and would refuse the whole
 * synchronisation with it).
 * @param playlistChanges The changes of playlists, as the device sent them.
 * @param now The time of the server.
 * @returns The changes to write.
 */
function buildPlaylistChanges(playlistChanges: SyncPlaylistChange[], now: Date): SyncPlaylistChange[] {
    return keepLastChangePerKey(playlistChanges, (change) => change.id).map((change) => ({
        ...change,
        modified_at: takeBackToNow(change.modified_at, now),
        is_deleted: change.is_deleted && change.id !== FAVORITES_PLAYLIST_ID,
    }));
}

/**
 * Prepare the changes of tracks of playlists of a device for the database: one change per track of a playlist,
 * and times that do not lie in the future.
 * @param entryChanges The changes of tracks of playlists, as the device sent them.
 * @param now The time of the server.
 * @returns The changes to write.
 */
function buildPlaylistEntryChanges(entryChanges: SyncPlaylistEntryChange[], now: Date): SyncPlaylistEntryChange[] {
    return keepLastChangePerKey(entryChanges, (change) => `${change.playlist_id}/${change.track_fingerprint}`).map((change) => ({
        ...change,
        modified_at: takeBackToNow(change.modified_at, now),
    }));
}

/**
 * Keep one change per row, the last one sent: a query writing many rows at once cannot write the same row twice.
 * @param changes The changes, in the order the device sent them.
 * @param buildKey Gives the key of the row a change targets.
 * @returns The last change of each row.
 */
function keepLastChangePerKey<Change>(changes: Change[], buildKey: (change: Change) => string): Change[] {
    const lastChangeByKey = new Map<string, Change>();
    for (const change of changes) lastChangeByKey.set(buildKey(change), change);

    return [...lastChangeByKey.values()];
}

/**
 * Take a time of a device back to the time of the server when it lies in the future.
 * @param time The time sent by the device.
 * @param now The time of the server.
 * @returns The earliest of both.
 */
function takeBackToNow(time: Date, now: Date): Date {
    return time > now ? now : time;
}
