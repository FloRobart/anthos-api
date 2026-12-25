import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform, TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import AppConfig from '../../config/AppConfig';
import { AppError } from '../models/AppError.model';
import { AudioCover } from './audio_metadata';
import { FingerprintAccumulator } from './fingerprint';



/* Folders of the storage: the music files, and the uploads being received. Both are on the same volume, so that
   a finished upload joins the music files by a rename, never by a copy */
const TRACKS_FOLDER = "tracks";
const UPLOADS_FOLDER = "uploads";

const COVER_FILE_SUFFIX = ".cover";
const UPLOAD_FILE_SUFFIX = ".part";

/* Free space always left on the disk of the storage: a full disk would also stop the database and the logs of the
   server, when they share it */
const MINIMUM_FREE_DISK_BYTES = 1024 * 1024 * 1024;

/* Codes of the errors of a stream: a full disk, and a client gone before the end of its upload */
const DISK_FULL_ERROR_CODE = "ENOSPC";
const INTERRUPTED_UPLOAD_ERROR_CODES: ReadonlySet<string> = new Set(["ECONNRESET", "ERR_STREAM_PREMATURE_CLOSE"]);



/**
 * Music file received, waiting among the uploads to join the music files.
 */
export type ReceivedUpload = {
    path: string;
    fingerprint: string;
    size_bytes: number;
};



/*=========*/
/* STARTUP */
/*=========*/
/**
 * Prepares the storage at startup: creates its folders, and deletes the uploads left by a server stopped in the
 * middle of them. The server must not start without a storage it can write in.
 * @throws Error if the storage cannot be created or written in
 */
export async function prepareStorage(): Promise<void> {
    const uploadsPath = path.join(AppConfig.storage_path, UPLOADS_FOLDER);

    await fsPromises.mkdir(path.join(AppConfig.storage_path, TRACKS_FOLDER), { recursive: true });
    await fsPromises.rm(uploadsPath, { recursive: true, force: true });
    await fsPromises.mkdir(uploadsPath, { recursive: true });
    await checkStorageWritable();
}


/**
 * Checks that the server can write in the storage.
 * @throws Error if the storage is missing or read-only
 */
export async function checkStorageWritable(): Promise<void> {
    await fsPromises.access(AppConfig.storage_path, fs.constants.W_OK);
}



/*=======*/
/* PATHS */
/*=======*/
/**
 * Gives the path of a music file. The files of a user are spread over 256 folders, by the first two characters of
 * their fingerprint: a folder holding tens of thousands of files would slow down every access to it.
 * @param userId The ID of the user
 * @param fingerprint The fingerprint of the file
 * @returns The absolute path of the file
 */
export function getTrackFilePath(userId: number, fingerprint: string): string {
    return path.join(AppConfig.storage_path, TRACKS_FOLDER, String(userId), fingerprint.slice(0, 2), fingerprint);
}


/**
 * Gives the path of the cover of a music file, read from its tags, next to the file.
 * @param userId The ID of the user
 * @param fingerprint The fingerprint of the music file
 * @returns The absolute path of the cover
 */
export function getCoverFilePath(userId: number, fingerprint: string): string {
    return getTrackFilePath(userId, fingerprint) + COVER_FILE_SUFFIX;
}



/*=========*/
/* UPLOADS */
/*=========*/
/**
 * Tells whether the disk of the storage can receive a file, while keeping MINIMUM_FREE_DISK_BYTES free.
 * @param sizeBytes The size of the file
 * @returns true if the file fits
 */
export async function hasFreeSpaceFor(sizeBytes: number): Promise<boolean> {
    const diskStatistics = await fsPromises.statfs(AppConfig.storage_path);
    const freeBytes = diskStatistics.bavail * diskStatistics.bsize;

    return freeBytes - sizeBytes >= MINIMUM_FREE_DISK_BYTES;
}


/**
 * Receives the body of an upload in a file of the uploads, chunk by chunk: only a few chunks are ever held in
 * memory, whatever the size of the file. The fingerprint is computed on the way, without reading the file again.
 * @param body The body of the request
 * @param expectedSizeBytes The size announced by the client (Content-Length)
 * @returns The file received, with its fingerprint
 * @throws AppError 400 if the upload is interrupted or incomplete, 507 if the disk is full
 */
export async function receiveUpload(body: Readable, expectedSizeBytes: number): Promise<ReceivedUpload> {
    const uploadPath = path.join(AppConfig.storage_path, UPLOADS_FOLDER, randomUUID() + UPLOAD_FILE_SUFFIX);
    const fingerprintAccumulator = new FingerprintAccumulator();

    try {
        await pipeline(body, buildFingerprintStage(fingerprintAccumulator), fs.createWriteStream(uploadPath, { flags: "wx" }));
    } catch (error) {
        await removeUpload(uploadPath);
        throw toUploadError(error);
    }

    if (fingerprintAccumulator.size !== expectedSizeBytes) {
        await removeUpload(uploadPath);
        throw new AppError("The music file was not received in whole", 400);
    }

    return { path: uploadPath, fingerprint: fingerprintAccumulator.digest(), size_bytes: fingerprintAccumulator.size };
}


/**
 * Deletes a file of the uploads. A file already moved among the music files, or already deleted, is ignored.
 * @param uploadPath The path of the file
 */
export async function removeUpload(uploadPath: string): Promise<void> {
    await fsPromises.rm(uploadPath, { force: true });
}



/*=============*/
/* MUSIC FILES */
/*=============*/
/**
 * Moves a received upload among the music files of its user, with its cover. A cover the new file does not have
 * any more is deleted.
 * @param userId The ID of the user
 * @param fingerprint The fingerprint of the file
 * @param uploadPath The path of the received upload
 * @param cover The cover read from the tags of the file, or null
 */
export async function storeTrackFiles(userId: number, fingerprint: string, uploadPath: string, cover: AudioCover | null): Promise<void> {
    const trackFilePath = getTrackFilePath(userId, fingerprint);
    const coverFilePath = getCoverFilePath(userId, fingerprint);

    await fsPromises.mkdir(path.dirname(trackFilePath), { recursive: true });
    await fsPromises.rename(uploadPath, trackFilePath);

    if (cover) {
        await fsPromises.writeFile(coverFilePath, cover.data);
        return;
    }

    await fsPromises.rm(coverFilePath, { force: true });
}


/**
 * Deletes a music file of a user and its cover. Files already deleted are ignored.
 * @param userId The ID of the user
 * @param fingerprint The fingerprint of the file
 */
export async function deleteTrackFiles(userId: number, fingerprint: string): Promise<void> {
    await fsPromises.rm(getTrackFilePath(userId, fingerprint), { force: true });
    await fsPromises.rm(getCoverFilePath(userId, fingerprint), { force: true });
}


/**
 * Deletes every music file of a user, with their covers.
 * @param userId The ID of the user
 */
export async function deleteUserFiles(userId: number): Promise<void> {
    await fsPromises.rm(path.join(AppConfig.storage_path, TRACKS_FOLDER, String(userId)), { recursive: true, force: true });
}



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Builds the stage of an upload that gives each chunk to the fingerprint, then passes it on unchanged.
 * @param fingerprintAccumulator The fingerprint being computed
 * @returns The stage, to put between the body and the file
 */
function buildFingerprintStage(fingerprintAccumulator: FingerprintAccumulator): Transform {
    return new Transform({
        transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback) {
            fingerprintAccumulator.update(chunk);
            callback(null, chunk);
        },
    });
}

/**
 * Converts an error of the streams of an upload into an AppError the client can read.
 * @param error The error of the streams
 * @returns An AppError 507 for a full disk, 400 for a client gone before the end, otherwise the error itself
 */
function toUploadError(error: unknown): unknown {
    const errorCode = (error as { code?: unknown } | null)?.code;
    if (errorCode === DISK_FULL_ERROR_CODE) return new AppError("The storage of the server is full", 507);
    if (typeof errorCode === "string" && INTERRUPTED_UPLOAD_ERROR_CODES.has(errorCode)) {
        return new AppError("The upload of the music file was interrupted", 400);
    }

    return error;
}
