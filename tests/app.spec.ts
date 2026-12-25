import axios from 'axios';
import { Express } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import AppConfig from '../src/config/AppConfig';
import { Database, Query } from '../src/core/models/Database.model';
import { readAudioMetadata } from '../src/core/utils/audio_metadata';
import { FingerprintAccumulator } from '../src/core/utils/fingerprint';
import { getTrackFilePath, prepareStorage } from '../src/core/utils/track_storage';



/* The .env of the developer must not change the environment of the tests (APP_ENV=dev would load Swagger) */
jest.mock('dotenv', () => ({ config: jest.fn() }));

/* The refusals are expected in these tests: nothing needs to be printed */
jest.mock('../src/core/utils/logger');

/* The authentication server is replaced by a mock */
jest.mock('axios');
const axiosGetMock = axios.get as jest.Mock;

/* music-metadata is an ES module, which Jest cannot load: the reading of the tags is replaced by a mock */
jest.mock('../src/core/utils/audio_metadata', () => ({ readAudioMetadata: jest.fn() }));
const readAudioMetadataMock = readAudioMetadata as jest.Mock;

/* The lines of the access log are kept in memory, to check what the API writes */
const mockAccessLogLines: string[] = [];
jest.mock('../src/core/middlewares/access_logger.middleware', () => {
    const { buildAccessLogger } = jest.requireActual('../src/core/middlewares/access_logger.middleware');

    return { accessLogger: buildAccessLogger('combined', { write: (line: string) => { mockAccessLogLines.push(line); } }) };
});

const VALID_AUTHORIZATION_HEADER = 'Bearer header.payload.signature';

const USER_FROM_AUTHENTICATION_SERVER = {
    id: 42,
    email: 'user@anthos.fr',
    pseudo: 'user',
    auth_methods_id: 1,
    is_connected: true,
    is_verified_email: true,
    last_logout_at: '2026-11-01T00:00:00.000Z',
    created_at: '2026-01-01T00:00:00.000Z',
};

const FILE_BYTES = Buffer.from(Array.from({ length: 4096 }, (_value, index) => index % 256));
const FILE_FINGERPRINT = computeFingerprint(FILE_BYTES);
const UNKNOWN_FINGERPRINT = 'e'.repeat(64);

/* A track of the user whose music file the server holds, as the database returns it */
const STORED_TRACK = {
    fingerprint: FILE_FINGERPRINT, title: 'Été indien', artist: 'The Band', album: null, album_artist: null, genre: null,
    release_year: null, track_number: null, disc_number: null, duration_ms: 1000, file_size: String(FILE_BYTES.length),
    mime_type: 'audio/mpeg', file_extension: 'mp3', is_uploaded: true, has_cover: false, weight_level: 0,
    weight_changed_at: null, play_count: 0, last_played_at: null, is_deleted: false, deletion_changed_at: null,
    sync_version: '7',
};

type HttpResponse = { status: number, headers: Headers, body: Buffer };



/**
 * Application tests, through a real HTTP server: the order of the middlewares and the headers of the responses.
 */
describe('Application tests', () => {
    let server: Server;
    let url: string;
    let executedQueries: Query[];
    let isDatabaseDown: boolean;


    beforeAll(async () => {
        await prepareStorage();
        await fs.mkdir(path.dirname(getTrackFilePath(42, FILE_FINGERPRINT)), { recursive: true });
        await fs.writeFile(getTrackFilePath(42, FILE_FINGERPRINT), FILE_BYTES);

        /* Loaded here: the access log of the mock must exist before the application is built */
        const app: Express = require('../src/app').default;

        server = app.listen(0, '127.0.0.1');
        await once(server, 'listening');
        url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });


    afterAll(async () => {
        server.close();
        await fs.rm(AppConfig.storage_path, { recursive: true, force: true });
    });


    beforeEach(() => {
        mockAccessLogLines.length = 0;
        executedQueries = [];
        isDatabaseDown = false;
        axiosGetMock.mockResolvedValue({ status: 200, data: USER_FROM_AUTHENTICATION_SERVER });
        readAudioMetadataMock.mockResolvedValue({
            title: null, artist: 'The Band', album: null, album_artist: null, genre: null, release_year: null,
            track_number: null, disc_number: null, duration_ms: 1000, cover: null,
        });

        const execute = async (query: Query): Promise<any[]> => answerLikeTheDatabase(query);
        jest.spyOn(Database, 'execute').mockImplementation(execute);
        jest.spyOn(Database, 'userTransaction').mockImplementation((_userId, queries) => queries(execute));
        jest.spyOn(Database, 'snapshot').mockImplementation((queries) => queries(execute));
    });


    afterEach(() => {
        jest.restoreAllMocks();
    });


    /**
     * Answers the queries like a database holding a single track of the user, whose file the server holds.
     * @param query The query
     * @returns The rows of the answer
     */
    function answerLikeTheDatabase(query: Query): object[] {
        executedQueries.push(query);
        if (isDatabaseDown) throw new Error('connect ECONNREFUSED');

        const fingerprint = query.values?.[1];
        if (query.text.includes('SELECT mime_type, cover_mime_type')) {
            return fingerprint === FILE_FINGERPRINT ? [{ mime_type: 'audio/mpeg', cover_mime_type: null }] : [];
        }
        if (query.text.includes('SUM(file_size)') && !query.text.includes('FILTER')) return [{ uploaded_bytes: '0' }];
        if (query.text.includes('SELECT is_uploaded')) return [];
        if (query.text.includes('FROM tracks WHERE user_id = $1 AND sync_version')) return [STORED_TRACK];
        if (query.text.includes('INSERT INTO tracks')) return [STORED_TRACK];
        if (query.text.includes('FILTER')) return [{ used_bytes: '4096', track_count: '1', uploaded_track_count: '1' }];

        return [];
    }


    /*========*/
    /* HEALTH */
    /*========*/
    describe('Health', () => {
        it('Tells that the server is running, without any authentication', async () => {
            const response = await request(`${url}/`, { authorization: undefined });

            expect(response.status).toBe(200);
            expect(response.body.toString()).toBe('HEALTH CHECK');
        });


        it('Checks the database and the storage', async () => {
            const response = await request(`${url}/health`, { authorization: undefined });

            expect(response.status).toBe(200);
            expect(JSON.parse(response.body.toString())).toEqual({ status: 'ok' });
        });


        it('Answers 503 while the database does not answer', async () => {
            isDatabaseDown = true;

            const response = await request(`${url}/health`, { authorization: undefined });

            expect(response.status).toBe(503);
        });
    });


    /*================*/
    /* AUTHENTICATION */
    /*================*/
    describe('Authentication', () => {
        it('Refuses a request without Authorization header, logged without any user, never kept by a cache', async () => {
            const response = await request(`${url}/storage`, { authorization: undefined });

            expect(response.status).toBe(401);
            expect(response.headers.get('cache-control')).toBe('no-store');
            expect(mockAccessLogLines[0]).toMatch(/^127\.0\.0\.1 - - \[.*"GET \/storage HTTP\/1\.1" 401 /);
        });


        it('Logs the id of the user, never the email', async () => {
            const response = await request(`${url}/storage`);

            expect(response.status).toBe(200);
            expect(mockAccessLogLines[0]).toMatch(/^127\.0\.0\.1 - 42 \[/);
            expect(mockAccessLogLines[0]).not.toContain('user@anthos.fr');
        });
    });


    /*=========*/
    /* STREAMS */
    /*=========*/
    describe('Streams', () => {
        it('Creates a stream token for the authenticated user', async () => {
            const response = await request(`${url}/streams/tokens`, {}, 'POST');
            const streamToken = JSON.parse(response.body.toString());

            expect(response.status).toBe(201);
            expect(streamToken.token).toMatch(/^42\.\d+\.[A-Za-z0-9_-]{43}$/);
            expect(new Date(streamToken.expires_at).getTime()).toBeGreaterThan(Date.now());
        });


        it('Sends a whole music file, which the browser may keep, without logging the token', async () => {
            const token = await createStreamToken(url);

            const response = await request(`${url}/streams/${FILE_FINGERPRINT}?token=${token}`, { authorization: undefined });

            expect(response.status).toBe(200);
            expect(response.body).toEqual(FILE_BYTES);
            expect(response.headers.get('content-type')).toBe('audio/mpeg');
            expect(response.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
            expect(response.headers.get('pragma')).toBeNull();
            expect(response.headers.get('accept-ranges')).toBe('bytes');
            expect(response.headers.get('content-encoding')).toBeNull();

            const streamLine = mockAccessLogLines.find((line) => line.includes(`/streams/${FILE_FINGERPRINT}`));
            expect(streamLine).toContain('token=HIDDEN');
            expect(streamLine).not.toContain(token);
        });


        it('Sends a range of the bytes of a music file', async () => {
            const token = await createStreamToken(url);

            const response = await request(`${url}/streams/${FILE_FINGERPRINT}?token=${token}`, { authorization: undefined, range: 'bytes=100-199' });

            expect(response.status).toBe(206);
            expect(response.body).toEqual(FILE_BYTES.subarray(100, 200));
            expect(response.headers.get('content-range')).toBe(`bytes 100-199/${FILE_BYTES.length}`);
        });


        it('Answers 416 to a range beyond the end of the file, without the headers of the cache', async () => {
            const token = await createStreamToken(url);

            const response = await request(`${url}/streams/${FILE_FINGERPRINT}?token=${token}`, { authorization: undefined, range: 'bytes=999999-' });

            expect(response.status).toBe(416);
            expect(response.headers.get('cache-control')).toBe('no-store');
            expect(response.headers.get('etag')).toBeNull();
        });


        it('Refuses a stream without a valid token', async () => {
            const response = await request(`${url}/streams/${FILE_FINGERPRINT}?token=42.1.forged`, { authorization: undefined });

            expect(response.status).toBe(401);
            expect(response.headers.get('cache-control')).toBe('no-store');
        });


        it('Answers 404 for a track whose file the server does not hold, and for a missing cover', async () => {
            const token = await createStreamToken(url);

            const unknownTrackResponse = await request(`${url}/streams/${UNKNOWN_FINGERPRINT}?token=${token}`, { authorization: undefined });
            const coverResponse = await request(`${url}/streams/${FILE_FINGERPRINT}/cover?token=${token}`, { authorization: undefined });

            expect(unknownTrackResponse.status).toBe(404);
            expect(coverResponse.status).toBe(404);
        });
    });


    /*========*/
    /* TRACKS */
    /*========*/
    describe('Tracks', () => {
        it('Receives a music file whose name holds accents, sent in UTF-8', async () => {
            const response = await request(`${url}/tracks/${FILE_FINGERPRINT}/file`, {
                'content-type': 'audio/mpeg',
                'x-file-name': Buffer.from('Été indien.mp3', 'utf8').toString('latin1'),
            }, 'PUT', FILE_BYTES);

            expect(response.status).toBe(200);
            expect(JSON.parse(response.body.toString())).toMatchObject({ fingerprint: FILE_FINGERPRINT, file_size: FILE_BYTES.length, sync_version: 7 });

            const upsert = executedQueries.find((query) => query.text.includes('INSERT INTO tracks'));
            expect(upsert?.values?.[3]).toBe('Été indien');
        });


        it.each([
            ['without name', {}],
            ['with an unsupported format', { 'x-file-name': 'notes.txt' }],
            ['with a folder in the name', { 'x-file-name': '../intro.mp3' }],
        ])('Refuses a music file sent %s', async (_description, headers) => {
            const response = await request(`${url}/tracks/${FILE_FINGERPRINT}/file`, { 'content-type': 'audio/mpeg', ...headers }, 'PUT', FILE_BYTES);

            expect(response.status).toBe(400);
        });
    });


    /*======*/
    /* SYNC */
    /*======*/
    describe('Sync', () => {
        it('Gives a page of changes', async () => {
            const response = await request(`${url}/sync/changes?since=3&limit=10`);
            const changes = JSON.parse(response.body.toString());

            expect(response.status).toBe(200);
            expect(changes).toMatchObject({ cursor: 7, has_more: false, playlists: [], playlist_entries: [] });
            expect(changes.tracks).toHaveLength(1);
        });


        it('Applies the changes of a device', async () => {
            const response = await request(`${url}/sync/changes`, { 'content-type': 'application/json' }, 'POST', Buffer.from(JSON.stringify({
                playlists: [{ id: '0f8fad5b-d9cb-469f-a165-70867728950e', name: 'Road trip', modified_at: '2026-12-12T10:00:00.000Z', is_deleted: false }],
            })));

            expect(response.status).toBe(200);
            expect(JSON.parse(response.body.toString())).toEqual({ tracks: 0, playlists: 0, playlist_entries: 0 });
        });


        it('Refuses invalid changes', async () => {
            const response = await request(`${url}/sync/changes`, { 'content-type': 'application/json' }, 'POST', Buffer.from(JSON.stringify({
                tracks: [{ fingerprint: 'not-a-fingerprint' }],
            })));

            expect(response.status).toBe(400);
        });
    });


    /*=========*/
    /* STORAGE */
    /*=========*/
    describe('Storage', () => {
        it('Gives what the music files of the user weigh, and the quota', async () => {
            const response = await request(`${url}/storage`);

            expect(response.status).toBe(200);
            expect(JSON.parse(response.body.toString())).toEqual({
                used_bytes: 4096, track_count: 1, uploaded_track_count: 1, quota_bytes: AppConfig.max_account_storage_bytes,
            });
        });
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
 * Creates a stream token for the user of the tests, through the API.
 * @param baseUrl The URL of the application
 * @returns The token
 */
async function createStreamToken(baseUrl: string): Promise<string> {
    const response = await request(`${baseUrl}/streams/tokens`, {}, 'POST');

    return JSON.parse(response.body.toString()).token;
}

/**
 * Sends a request to the application, authenticated unless the Authorization header is set to undefined.
 * @param url The URL of the route
 * @param headers The headers of the request, added to the Authorization or replacing it
 * @param method The HTTP method
 * @param body The body of the request
 * @returns The status, the headers and the bytes of the response
 */
async function request(url: string, headers: Record<string, string | undefined> = {}, method: string = 'GET', body?: Buffer): Promise<HttpResponse> {
    const requestHeaders: Record<string, string> = {};

    for (const [name, value] of Object.entries({ authorization: VALID_AUTHORIZATION_HEADER, ...headers })) {
        if (value !== undefined) requestHeaders[name] = value;
    }

    const response = await fetch(url, { method, headers: requestHeaders, body: body === undefined ? undefined : new Uint8Array(body) });

    return { status: response.status, headers: response.headers, body: Buffer.from(await response.arrayBuffer()) };
}
