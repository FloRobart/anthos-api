import { SyncChangesBodySchema, SyncChangesQuerySchema } from '../../../src/modules/sync/sync.schema';



const FINGERPRINT = 'a'.repeat(64);

/* The smallest change of a track a device can send */
const TRACK_CHANGE = {
    fingerprint: FINGERPRINT,
    title: 'Intro',
    duration_ms: 215000,
    file_size: 5242880,
    file_extension: 'mp3',
};



/**
 * Sync schema tests
 */
describe('Sync schema tests', () => {
    it('Fills the missing lists and the missing tags', () => {
        const body = SyncChangesBodySchema.parse({ tracks: [TRACK_CHANGE] });

        expect(body.playlists).toEqual([]);
        expect(body.playlist_entries).toEqual([]);
        expect(body.tracks[0]).toMatchObject({ artist: null, album: null, release_year: null, play_count_delta: 0 });
    });


    it('Cleans the texts of the tags: trimmed, cut to the size of their column, blank ones null', () => {
        const body = SyncChangesBodySchema.parse({
            tracks: [{ ...TRACK_CHANGE, title: '  Intro  ', artist: '   ', album: 'a'.repeat(600), file_extension: 'MP3' }],
        });

        expect(body.tracks[0]).toMatchObject({ title: 'Intro', artist: null, file_extension: 'mp3' });
        expect(body.tracks[0].album).toHaveLength(500);
    });


    it('Reads the times of the changes with their offset', () => {
        const body = SyncChangesBodySchema.parse({
            tracks: [{ ...TRACK_CHANGE, weight_level: 3, weight_changed_at: '2026-12-12T11:00:00.000+01:00' }],
        });

        expect(body.tracks[0].weight_changed_at).toEqual(new Date('2026-12-12T10:00:00.000Z'));
    });


    it.each([
        ['a frequency without its time', { weight_level: 3 }],
        ['a time of frequency without its frequency', { weight_changed_at: '2026-12-12T10:00:00.000Z' }],
        ['a deletion without its time', { is_deleted: true }],
        ['a frequency above the largest', { weight_level: 21, weight_changed_at: '2026-12-12T10:00:00.000Z' }],
        ['a frequency below the smallest', { weight_level: -11, weight_changed_at: '2026-12-12T10:00:00.000Z' }],
        ['a blank title', { title: '   ' }],
        ['an unsupported format', { file_extension: 'exe' }],
        ['an uppercase fingerprint', { fingerprint: 'A'.repeat(64) }],
        ['a negative number of plays', { play_count_delta: -1 }],
        ['an empty file', { file_size: 0 }],
        ['a time without offset', { last_played_at: '2026-12-12T10:00:00' }],
    ])('Refuses %s', (_description, change) => {
        expect(SyncChangesBodySchema.safeParse({ tracks: [{ ...TRACK_CHANGE, ...change }] }).success).toBe(false);
    });


    it('Refuses more changes than a synchronisation can hold', () => {
        const tracks = Array.from({ length: 501 }, () => TRACK_CHANGE);

        expect(SyncChangesBodySchema.safeParse({ tracks }).success).toBe(false);
    });


    it('Gives the default page of changes, and refuses a page too large', () => {
        expect(SyncChangesQuerySchema.parse({})).toEqual({ since: 0, limit: 1000 });
        expect(SyncChangesQuerySchema.parse({ since: '1234', limit: '50' })).toEqual({ since: 1234, limit: 50 });
        expect(SyncChangesQuerySchema.safeParse({ limit: '2001' }).success).toBe(false);
        expect(SyncChangesQuerySchema.safeParse({ since: '-1' }).success).toBe(false);
    });
});
