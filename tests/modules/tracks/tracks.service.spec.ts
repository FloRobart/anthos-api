import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import AppConfig from '../../../src/config/AppConfig';
import { AppError } from '../../../src/core/models/AppError.model';
import { Database, Query } from '../../../src/core/models/Database.model';
import { readAudioMetadata } from '../../../src/core/utils/audio_metadata';
import { FingerprintAccumulator } from '../../../src/core/utils/fingerprint';
import * as TrackStorage from '../../../src/core/utils/track_storage';
import * as TracksService from '../../../src/modules/tracks/tracks.service';



/* music-metadata is an ES module, which Jest cannot load: the reading of the tags is replaced by a mock */
jest.mock('../../../src/core/utils/audio_metadata', () => ({ readAudioMetadata: jest.fn() }));
const readAudioMetadataMock = readAudioMetadata as jest.Mock;

const USER_ID = 42;
const FILE_BYTES = Buffer.from(Array.from({ length: 300000 }, (_value, index) => (index * 7) % 256));
const FILE_FINGERPRINT = computeFingerprint(FILE_BYTES);
const COVER_BYTES = Buffer.from('fake jpeg bytes');

/* What the tags of the file tell */
const FILE_METADATA = {
    title: null,
    artist: 'The Band',
    album: 'First Album',
    album_artist: null,
    genre: 'Rock',
    release_year: 2026,
    track_number: 1,
    disc_number: null,
    duration_ms: 215000,
    cover: { mime_type: 'image/jpeg', data: COVER_BYTES },
};



/**
 * Tracks service tests: the upload of a music file, through a real storage on the disk
 */
describe('Tracks service tests', () => {
    let executedQueries: Query[];
    let uploadedBytesOfOtherFiles: number;
    let failRecording: boolean;


    beforeAll(async () => {
        await TrackStorage.prepareStorage();
    });


    afterAll(async () => {
        await fs.rm(AppConfig.storage_path, { recursive: true, force: true });
    });


    beforeEach(() => {
        executedQueries = [];
        uploadedBytesOfOtherFiles = 0;
        failRecording = false;
        readAudioMetadataMock.mockResolvedValue(FILE_METADATA);

        const execute = async (query: Query): Promise<any[]> => {
            executedQueries.push(query);
            if (query.text.includes('SUM(file_size)')) return [{ uploaded_bytes: String(uploadedBytesOfOtherFiles) }];
            if (query.text.includes('SELECT is_uploaded')) return [];
            if (failRecording) throw new AppError('Failed to record track', 500);

            return [buildRecordedTrack()];
        };
        jest.spyOn(Database, 'execute').mockImplementation(execute);
        jest.spyOn(Database, 'userTransaction').mockImplementation((_userId, queries) => queries(execute));
        jest.spyOn(TrackStorage, 'hasFreeSpaceFor').mockResolvedValue(true);
    });


    afterEach(async () => {
        jest.restoreAllMocks();
        await fs.rm(path.join(AppConfig.storage_path, 'tracks', String(USER_ID)), { recursive: true, force: true });
    });


    it('Stores the file under its fingerprint with its cover, and records the tags of the file', async () => {
        const track = await TracksService.uploadTrackFile(buildUpload(), Readable.from([FILE_BYTES]));

        expect(track.fingerprint).toBe(FILE_FINGERPRINT);
        expect(await fs.readFile(TrackStorage.getTrackFilePath(USER_ID, FILE_FINGERPRINT))).toEqual(FILE_BYTES);
        expect(await fs.readFile(TrackStorage.getCoverFilePath(USER_ID, FILE_FINGERPRINT))).toEqual(COVER_BYTES);
        expect(await listUploads()).toEqual([]);

        const upsert = executedQueries.find((query) => query.text.includes('INSERT INTO tracks'));
        expect(upsert?.values).toEqual([
            USER_ID, FILE_FINGERPRINT, null, '01 - Intro', 'The Band', 'First Album', null, 'Rock', 2026, 1, null,
            215000, FILE_BYTES.length, 'audio/mpeg', 'mp3', 'image/jpeg',
        ]);
    });


    it('Refuses bytes that do not give the fingerprint of the URL, and keeps nothing', async () => {
        const upload = buildUpload({ fingerprint: 'f'.repeat(64) });

        await expect(TracksService.uploadTrackFile(upload, Readable.from([FILE_BYTES]))).rejects.toMatchObject({ httpStatus: 400 });

        expect(await listUploads()).toEqual([]);
        await expect(fs.access(TrackStorage.getTrackFilePath(USER_ID, 'f'.repeat(64)))).rejects.toThrow();
    });


    it('Refuses a file the server cannot read as music, and keeps nothing', async () => {
        readAudioMetadataMock.mockResolvedValue(null);

        await expect(TracksService.uploadTrackFile(buildUpload(), Readable.from([FILE_BYTES]))).rejects.toMatchObject({ httpStatus: 415 });

        expect(await listUploads()).toEqual([]);
        await expect(fs.access(TrackStorage.getTrackFilePath(USER_ID, FILE_FINGERPRINT))).rejects.toThrow();
    });


    it('Refuses an incomplete upload', async () => {
        const upload = buildUpload({ size_bytes: FILE_BYTES.length + 1 });

        await expect(TracksService.uploadTrackFile(upload, Readable.from([FILE_BYTES]))).rejects.toMatchObject({ httpStatus: 400 });

        expect(await listUploads()).toEqual([]);
    });


    it('Refuses a file that would take the account over its quota, before reading its bytes', async () => {
        uploadedBytesOfOtherFiles = AppConfig.max_account_storage_bytes - FILE_BYTES.length + 1;
        const receiveUpload = jest.spyOn(TrackStorage, 'receiveUpload');

        await expect(TracksService.uploadTrackFile(buildUpload(), Readable.from([FILE_BYTES]))).rejects.toMatchObject({ httpStatus: 507 });

        expect(receiveUpload).not.toHaveBeenCalled();
    });


    it('Refuses a file when the disk is full, before reading its bytes', async () => {
        jest.spyOn(TrackStorage, 'hasFreeSpaceFor').mockResolvedValue(false);
        const receiveUpload = jest.spyOn(TrackStorage, 'receiveUpload');

        await expect(TracksService.uploadTrackFile(buildUpload(), Readable.from([FILE_BYTES]))).rejects.toMatchObject({ httpStatus: 507 });

        expect(receiveUpload).not.toHaveBeenCalled();
    });


    it('Deletes the new file again when its track cannot be recorded', async () => {
        failRecording = true;

        await expect(TracksService.uploadTrackFile(buildUpload(), Readable.from([FILE_BYTES]))).rejects.toMatchObject({ httpStatus: 500 });

        await expect(fs.access(TrackStorage.getTrackFilePath(USER_ID, FILE_FINGERPRINT))).rejects.toThrow();
        await expect(fs.access(TrackStorage.getCoverFilePath(USER_ID, FILE_FINGERPRINT))).rejects.toThrow();
        expect(await listUploads()).toEqual([]);
    });
});



/*=========*/
/* HELPERS */
/*=========*/
/**
 * Computes the fingerprint of a whole file.
 * @param bytes The bytes of the file
 * @returns The fingerprint
 */
function computeFingerprint(bytes: Buffer): string {
    const accumulator = new FingerprintAccumulator();
    accumulator.update(bytes);

    return accumulator.digest();
}

/**
 * Builds the upload of the test file.
 * @param fields The fields to replace
 * @returns The upload
 */
function buildUpload(fields: object = {}) {
    return { user_id: USER_ID, fingerprint: FILE_FINGERPRINT, file_name: '01 - Intro.mp3', size_bytes: FILE_BYTES.length, ...fields };
}

/**
 * Builds the track the database returns once the file is recorded.
 * @returns The row
 */
function buildRecordedTrack(): object {
    return {
        fingerprint: FILE_FINGERPRINT, title: '01 - Intro', artist: 'The Band', album: 'First Album', album_artist: null,
        genre: 'Rock', release_year: 2026, track_number: 1, disc_number: null, duration_ms: 215000,
        file_size: String(FILE_BYTES.length), mime_type: 'audio/mpeg', file_extension: 'mp3', is_uploaded: true,
        has_cover: true, weight_level: 0, weight_changed_at: null, play_count: 0, last_played_at: null,
        is_deleted: false, deletion_changed_at: null, sync_version: '12',
    };
}

/**
 * Lists the files left in the uploads.
 * @returns The names of the files
 */
async function listUploads(): Promise<string[]> {
    return fs.readdir(path.join(AppConfig.storage_path, 'uploads'));
}
