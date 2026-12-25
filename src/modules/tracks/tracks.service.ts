import { Readable } from 'node:stream';
import { ZodError } from 'zod';
import AppConfig from '../../config/AppConfig';
import { AppError } from '../../core/models/AppError.model';
import { Database, QueryExecutor } from '../../core/models/Database.model';
import { getAudioMimeType, readFileExtension } from '../../core/utils/audio_formats';
import { AudioMetadata, readAudioMetadata } from '../../core/utils/audio_metadata';
import * as TrackStorage from '../../core/utils/track_storage';
import * as TracksRepository from './tracks.repository';
import { TracksSchema } from './tracks.schema';
import { Track, TrackUpload, TrackUploadedRow } from './tracks.types';



/* Bytes the music files of a user can weigh in total: without this limit, a few accounts could fill the disk */
const MAX_ACCOUNT_STORAGE_BYTES = AppConfig.max_account_storage_bytes;

const BYTES_PER_GIBIBYTE = 1024 * 1024 * 1024;

/* Longest title: the size of the title column */
const TITLE_MAX_LENGTH = 500;

/* Title of a file whose name holds nothing but its extension */
const UNTITLED_TRACK_TITLE = "Untitled";

/* Weighs the music files of a user outside any transaction, before the bytes of an upload are received */
const executeOutsideTransaction: QueryExecutor = (query) => Database.execute(query);



/*========*/
/* UPLOAD */
/*========*/
/**
 * Receive the music file of a track of a user, then record it: the devices of the user can then download it,
 * and the web version stream it.
 * The quota and the free space are checked before the bytes are read, and the quota again once they are received,
 * in the transaction holding the lock of the user: two uploads sent at the same time cannot both pass the quota.
 * The file is checked before it is kept: its bytes must give the fingerprint of the URL, and its format must be read.
 * @param upload The upload: the user, the fingerprint, the name and the size of the file.
 * @param body The bytes of the file, read chunk by chunk.
 * @returns The track, with the tags of its file.
 * @throws AppError 400 if the bytes do not match the fingerprint or are incomplete, 415 if the file is not a music file
 * the API can read, 507 if the files of the user would weigh too much or the disk is full, or if there is an issue
 * recording the track.
 */
export async function uploadTrackFile(upload: TrackUpload, body: Readable): Promise<Track> {
    await checkAccountStorage(executeOutsideTransaction, upload.user_id, upload.fingerprint, upload.size_bytes);
    await checkFreeDiskSpace(upload.size_bytes);

    const receivedUpload = await TrackStorage.receiveUpload(body, upload.size_bytes);
    try {
        checkFingerprint(receivedUpload.fingerprint, upload.fingerprint);
        const metadata = await readUploadedMetadata(receivedUpload.path);
        const trackRow = buildUploadedTrackRow(upload, metadata);

        const track = await Database.userTransaction(upload.user_id, (execute) => {
            return storeUploadedTrack(execute, trackRow, receivedUpload.path, metadata);
        });

        return TracksSchema.parse(track);
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse track (file stored successfully)", 500) : error;
    } finally {
        /* Nothing left to remove once the file joined the music files of the user */
        await TrackStorage.removeUpload(receivedUpload.path);
    }
}



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Move a received music file among the files of its user, then record its track, in the transaction holding the
 * lock of the user. A file that was not on the server before is deleted again if its track cannot be recorded:
 * no file is ever kept without its track.
 * @param execute The executor of the transaction.
 * @param trackRow The track to record.
 * @param uploadPath The path of the received file.
 * @param metadata The tags of the file, with its cover.
 * @returns The recorded track.
 * @throws AppError 507 if the files of the user would weigh too much, or if there is an issue recording the track.
 */
async function storeUploadedTrack(execute: QueryExecutor, trackRow: TrackUploadedRow, uploadPath: string, metadata: AudioMetadata): Promise<Track> {
    const wasUploaded = await TracksRepository.isTrackUploaded(execute, trackRow.user_id, trackRow.fingerprint);
    if (!wasUploaded) await checkAccountStorage(execute, trackRow.user_id, trackRow.fingerprint, trackRow.file_size);

    await TrackStorage.storeTrackFiles(trackRow.user_id, trackRow.fingerprint, uploadPath, metadata.cover);
    try {
        return await TracksRepository.upsertUploadedTrack(execute, trackRow);
    } catch (error) {
        if (!wasUploaded) await TrackStorage.deleteTrackFiles(trackRow.user_id, trackRow.fingerprint);
        throw error;
    }
}

/**
 * Check that the music files of a user can weigh one more file, without going over MAX_ACCOUNT_STORAGE_BYTES.
 * A file the server already holds is not counted twice: sending it again always passes.
 * @param execute The executor of the query: the pool, or the transaction holding the lock of the user.
 * @param userId The ID of the user.
 * @param fingerprint The fingerprint of the file.
 * @param sizeBytes The size of the file.
 * @throws AppError 507 if the music files of the user would weigh more than the limit.
 */
async function checkAccountStorage(execute: QueryExecutor, userId: number, fingerprint: string, sizeBytes: number): Promise<void> {
    const otherFilesBytes = await TracksRepository.sumOtherUploadedFileSizes(execute, userId, fingerprint);
    if (otherFilesBytes + sizeBytes <= MAX_ACCOUNT_STORAGE_BYTES) return;

    throw new AppError(`The music files of a user cannot weigh more than ${MAX_ACCOUNT_STORAGE_BYTES / BYTES_PER_GIBIBYTE} GiB in total`, 507);
}

/**
 * Check that the disk of the storage can receive a file.
 * @param sizeBytes The size of the file.
 * @throws AppError 507 if the disk is full.
 */
async function checkFreeDiskSpace(sizeBytes: number): Promise<void> {
    if (await TrackStorage.hasFreeSpaceFor(sizeBytes)) return;

    throw new AppError("The storage of the server is full", 507);
}

/**
 * Check that the bytes received are the ones of the track named by the URL.
 * @param receivedFingerprint The fingerprint of the bytes received.
 * @param expectedFingerprint The fingerprint of the URL.
 * @throws AppError 400 if they differ.
 */
function checkFingerprint(receivedFingerprint: string, expectedFingerprint: string): void {
    if (receivedFingerprint === expectedFingerprint) return;

    throw new AppError("The music file does not match its fingerprint", 400);
}

/**
 * Read the tags of a received music file.
 * @param filePath The path of the file.
 * @returns The tags and the duration of the file.
 * @throws AppError 415 if the file is not a music file the API can read.
 */
async function readUploadedMetadata(filePath: string): Promise<AudioMetadata> {
    const metadata = await readAudioMetadata(filePath);
    if (metadata) return metadata;

    throw new AppError("The file is not a music file the server can read", 415);
}

/**
 * Build the row of a track whose music file was received.
 * @param upload The upload: the user, the fingerprint, the name and the size of the file.
 * @param metadata The tags of the file.
 * @returns The row to record.
 */
function buildUploadedTrackRow(upload: TrackUpload, metadata: AudioMetadata): TrackUploadedRow {
    const fileExtension = readFileExtension(upload.file_name);

    return {
        user_id: upload.user_id,
        fingerprint: upload.fingerprint,
        title: metadata.title,
        fallback_title: buildTitleFromFileName(upload.file_name),
        artist: metadata.artist,
        album: metadata.album,
        album_artist: metadata.album_artist,
        genre: metadata.genre,
        release_year: metadata.release_year,
        track_number: metadata.track_number,
        disc_number: metadata.disc_number,
        duration_ms: metadata.duration_ms,
        file_size: upload.size_bytes,
        mime_type: getAudioMimeType(fileExtension),
        file_extension: fileExtension,
        cover_mime_type: metadata.cover?.mime_type ?? null,
    };
}

/**
 * Build the title of a track from the name of its file, for a file whose tags have no title.
 * @param fileName The name of the file (example: "01 - Intro.mp3").
 * @returns The name without its extension (example: "01 - Intro").
 */
function buildTitleFromFileName(fileName: string): string {
    const title = fileName.slice(0, fileName.lastIndexOf(".")).trim().slice(0, TITLE_MAX_LENGTH).trim();

    return title || UNTITLED_TRACK_TITLE;
}
