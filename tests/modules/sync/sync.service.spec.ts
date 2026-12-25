import { Database, QueryExecutor } from '../../../src/core/models/Database.model';
import * as TrackStorage from '../../../src/core/utils/track_storage';
import * as SyncRepository from '../../../src/modules/sync/sync.repository';
import { FAVORITES_PLAYLIST_ID, SyncChangesBodySchema } from '../../../src/modules/sync/sync.schema';
import * as SyncService from '../../../src/modules/sync/sync.service';



const USER_ID = 42;
const PLAYLIST_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const NOW = new Date('2026-12-12T10:00:00.000Z');

/* The executor given to the queries of the transactions: the repository is mocked, it is never called */
const transactionExecutor = jest.fn() as unknown as QueryExecutor;



/**
 * Sync service tests
 */
describe('Sync service tests', () => {
    beforeEach(() => {
        jest.spyOn(Database, 'snapshot').mockImplementation((queries) => queries(transactionExecutor));
        jest.spyOn(Database, 'userTransaction').mockImplementation((_userId, queries) => queries(transactionExecutor));
    });


    afterEach(() => {
        jest.restoreAllMocks();
        jest.useRealTimers();
    });


    /*========*/
    /* SELECT */
    /*========*/
    describe('Pages of changes', () => {
        it('Gives every row, and the last version as cursor, when the tables hold no more than a page', async () => {
            mockChangedRows([3, 7], [5], [9]);

            const changes = await SyncService.selectChanges(USER_ID, { since: 2, limit: 10 });

            expect(changes.cursor).toBe(9);
            expect(changes.has_more).toBe(false);
            expect(changes.tracks).toHaveLength(2);
            expect(changes.playlists).toHaveLength(1);
            expect(changes.playlist_entries).toHaveLength(1);
        });


        it('Gives back the same cursor when nothing changed', async () => {
            mockChangedRows([], [], []);

            const changes = await SyncService.selectChanges(USER_ID, { since: 1234, limit: 10 });

            expect(changes).toEqual({ tracks: [], playlists: [], playlist_entries: [], cursor: 1234, has_more: false });
        });


        it('Stops the page at the version below which no row of any table is left out', async () => {
            /* limit = 3: each table was read up to 4 rows. The 3 smallest versions are 1, 2 and 4 */
            mockChangedRows([1, 4, 6, 8], [2, 10], [5]);

            const changes = await SyncService.selectChanges(USER_ID, { since: 0, limit: 3 });

            expect(changes.cursor).toBe(4);
            expect(changes.has_more).toBe(true);
            expect(changes.tracks.map((row) => row.sync_version)).toEqual([1, 4]);
            expect(changes.playlists.map((row) => row.sync_version)).toEqual([2]);
            expect(changes.playlist_entries).toEqual([]);
        });


        it('Reads one more row than the page holds from each table, from one snapshot', async () => {
            const { selectTrackChanges } = mockChangedRows([], [], []);

            await SyncService.selectChanges(USER_ID, { since: 7, limit: 50 });

            expect(Database.snapshot).toHaveBeenCalledTimes(1);
            expect(selectTrackChanges).toHaveBeenCalledWith(transactionExecutor, USER_ID, 7, 51);
        });
    });


    /*========*/
    /* UPSERT */
    /*========*/
    describe('Changes of a device', () => {
        it('Applies everything in one transaction of the user, the favourites first and the playlists before their tracks', async () => {
            const calls = mockRepositoryWrites();

            const appliedChanges = await SyncService.applyChanges(USER_ID, parseBody({
                tracks: [buildTrackChange({ play_count_delta: 1 })],
                playlists: [{ id: PLAYLIST_ID, name: 'Road trip', modified_at: '2026-12-12T09:00:00.000Z', is_deleted: false }],
                playlist_entries: [{ playlist_id: PLAYLIST_ID, track_fingerprint: 'a'.repeat(64), sort_position: 1, modified_at: '2026-12-12T09:00:00.000Z', is_deleted: false }],
            }));

            expect(Database.userTransaction).toHaveBeenCalledWith(USER_ID, expect.any(Function));
            expect(calls).toEqual(['favorites', 'tracks', 'playlists', 'entries']);
            expect(appliedChanges).toEqual({ tracks: 1, playlists: 1, playlist_entries: 1 });
        });


        it('Keeps the last change of a row sent twice, and gives the type of the file', async () => {
            mockRepositoryWrites();

            await SyncService.applyChanges(USER_ID, parseBody({
                tracks: [buildTrackChange({ title: 'First' }), buildTrackChange({ title: 'Last', file_extension: 'flac' })],
            }));

            const trackChanges = (SyncRepository.upsertTrackChanges as jest.Mock).mock.calls[0][2];
            expect(trackChanges).toHaveLength(1);
            expect(trackChanges[0]).toMatchObject({ title: 'Last', mime_type: 'audio/flac' });
        });


        it('Takes the times of the future back to the time of the server', async () => {
            jest.useFakeTimers({ now: NOW });
            mockRepositoryWrites();

            await SyncService.applyChanges(USER_ID, parseBody({
                tracks: [buildTrackChange({ weight_level: 5, weight_changed_at: '2030-01-01T00:00:00.000Z', last_played_at: '2026-12-12T09:00:00.000Z' })],
                playlists: [{ id: PLAYLIST_ID, name: 'Road trip', modified_at: '2099-01-01T00:00:00.000Z', is_deleted: false }],
            }));

            const trackChange = (SyncRepository.upsertTrackChanges as jest.Mock).mock.calls[0][2][0];
            const playlistChange = (SyncRepository.upsertPlaylistChanges as jest.Mock).mock.calls[0][2][0];
            expect(trackChange.weight_changed_at).toEqual(NOW);
            expect(trackChange.last_played_at).toEqual(new Date('2026-12-12T09:00:00.000Z'));
            expect(playlistChange.modified_at).toEqual(NOW);
        });


        it('Never deletes the favourites', async () => {
            mockRepositoryWrites();

            await SyncService.applyChanges(USER_ID, parseBody({
                playlists: [{ id: FAVORITES_PLAYLIST_ID, name: 'Favoris', modified_at: '2026-12-12T09:00:00.000Z', is_deleted: true }],
            }));

            const playlistChange = (SyncRepository.upsertPlaylistChanges as jest.Mock).mock.calls[0][2][0];
            expect(playlistChange.is_deleted).toBe(false);
        });


        it('Deletes the music files of the deleted tracks from the storage', async () => {
            mockRepositoryWrites();
            jest.spyOn(SyncRepository, 'releaseFilesOfDeletedTracks').mockResolvedValue(['b'.repeat(64), 'c'.repeat(64)]);
            const deleteTrackFiles = jest.spyOn(TrackStorage, 'deleteTrackFiles').mockResolvedValue();

            await SyncService.applyChanges(USER_ID, parseBody({
                tracks: [buildTrackChange({ is_deleted: true, deletion_changed_at: '2026-12-12T09:00:00.000Z' })],
            }));

            expect(deleteTrackFiles).toHaveBeenCalledWith(USER_ID, 'b'.repeat(64));
            expect(deleteTrackFiles).toHaveBeenCalledWith(USER_ID, 'c'.repeat(64));
        });


        it('Does not look for files to delete when no track was deleted', async () => {
            mockRepositoryWrites();
            const releaseFiles = jest.spyOn(SyncRepository, 'releaseFilesOfDeletedTracks').mockResolvedValue([]);

            await SyncService.applyChanges(USER_ID, parseBody({ tracks: [buildTrackChange({ play_count_delta: 2 })] }));

            expect(releaseFiles).not.toHaveBeenCalled();
        });
    });
});



/*=========*/
/* HELPERS */
/*=========*/
/**
 * Mocks the rows the repository reads, given their versions.
 * @param trackVersions The versions of the tracks
 * @param playlistVersions The versions of the playlists
 * @param entryVersions The versions of the tracks of playlists
 * @returns The mocks of the repository
 */
function mockChangedRows(trackVersions: number[], playlistVersions: number[], entryVersions: number[]) {
    const selectTrackChanges = jest.spyOn(SyncRepository, 'selectTrackChanges').mockResolvedValue(trackVersions.map(buildTrackRow) as never);
    jest.spyOn(SyncRepository, 'selectPlaylistChanges').mockResolvedValue(playlistVersions.map(buildPlaylistRow) as never);
    jest.spyOn(SyncRepository, 'selectPlaylistEntryChanges').mockResolvedValue(entryVersions.map(buildEntryRow) as never);

    return { selectTrackChanges };
}

/**
 * Mocks the writes of the repository, each one taking every change it is given.
 * @returns The names of the writes, in the order they are called
 */
function mockRepositoryWrites(): string[] {
    const calls: string[] = [];
    jest.spyOn(SyncRepository, 'insertFavoritesPlaylist').mockImplementation(async () => { calls.push('favorites'); });
    jest.spyOn(SyncRepository, 'upsertTrackChanges').mockImplementation(async (_execute, _userId, changes) => { calls.push('tracks'); return changes.length; });
    jest.spyOn(SyncRepository, 'upsertPlaylistChanges').mockImplementation(async (_execute, _userId, changes) => { calls.push('playlists'); return changes.length; });
    jest.spyOn(SyncRepository, 'upsertPlaylistEntryChanges').mockImplementation(async (_execute, _userId, changes) => { calls.push('entries'); return changes.length; });

    return calls;
}

/**
 * Parses the body of a synchronisation, like the validator of the route.
 * @param body The body sent by the device
 * @returns The validated changes
 */
function parseBody(body: object) {
    return SyncChangesBodySchema.parse(body);
}

/**
 * Builds the change of a track a device sends.
 * @param fields The fields to add or replace
 * @returns The change
 */
function buildTrackChange(fields: object = {}): object {
    return { fingerprint: 'a'.repeat(64), title: 'Intro', duration_ms: 215000, file_size: 5242880, file_extension: 'mp3', ...fields };
}

/**
 * Builds a track as the database returns it, the version being a string like the BIGINT of PostgreSQL.
 * @param syncVersion The version of the row
 * @param index The position of the row, which gives it its own fingerprint
 * @returns The row
 */
function buildTrackRow(syncVersion: number, index: number): object {
    return {
        fingerprint: String(index).padStart(64, '0'), title: 'Intro', artist: null, album: null, album_artist: null, genre: null,
        release_year: null, track_number: null, disc_number: null, duration_ms: 215000, file_size: '5242880',
        mime_type: 'audio/mpeg', file_extension: 'mp3', is_uploaded: false, has_cover: false, weight_level: 0,
        weight_changed_at: null, play_count: 0, last_played_at: null, is_deleted: false, deletion_changed_at: null,
        sync_version: String(syncVersion),
    };
}

/**
 * Builds a playlist as the database returns it.
 * @param syncVersion The version of the row
 * @returns The row
 */
function buildPlaylistRow(syncVersion: number): object {
    return { id: PLAYLIST_ID, name: 'Road trip', is_favorites: false, modified_at: NOW, is_deleted: false, sync_version: String(syncVersion) };
}

/**
 * Builds a track of a playlist as the database returns it.
 * @param syncVersion The version of the row
 * @returns The row
 */
function buildEntryRow(syncVersion: number): object {
    return { playlist_id: PLAYLIST_ID, track_fingerprint: 'a'.repeat(64), sort_position: 1, modified_at: NOW, is_deleted: false, sync_version: String(syncVersion) };
}
