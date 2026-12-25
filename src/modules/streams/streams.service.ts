import { ZodError } from 'zod';
import AppConfig from '../../config/AppConfig';
import { AppError } from '../../core/models/AppError.model';
import * as StreamTokens from '../../core/utils/stream_token';
import { getCoverFilePath, getTrackFilePath } from '../../core/utils/track_storage';
import * as StreamsRepository from './streams.repository';
import { StreamableTracksSchema, StreamFilesSchema, StreamTokensSchema } from './streams.schema';
import { StreamableTrack, StreamFile, StreamToken } from './streams.types';



/*========*/
/* SELECT */
/*========*/
/**
 * Get the music file of a track of a user, to send it.
 * @param userId The ID of the user.
 * @param fingerprint The fingerprint of the track.
 * @returns The path and the type of the music file.
 * @throws AppError 404 if the server holds no file for this track, or if there is an issue retrieving the track.
 */
export async function selectTrackFile(userId: number, fingerprint: string): Promise<StreamFile> {
    try {
        const track = await selectStreamableTrack(userId, fingerprint);

        return StreamFilesSchema.parse({ path: getTrackFilePath(userId, fingerprint), mime_type: track.mime_type });
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse track", 500) : error;
    }
}

/**
 * Get the cover of a track of a user, read from the tags of its music file, to send it.
 * @param userId The ID of the user.
 * @param fingerprint The fingerprint of the track.
 * @returns The path and the type of the cover.
 * @throws AppError 404 if the server holds no file for this track or if its file has no cover, or if there is an
 * issue retrieving the track.
 */
export async function selectCoverFile(userId: number, fingerprint: string): Promise<StreamFile> {
    try {
        const track = await selectStreamableTrack(userId, fingerprint);
        if (track.cover_mime_type === null) throw new AppError("No cover found", 404);

        return StreamFilesSchema.parse({ path: getCoverFilePath(userId, fingerprint), mime_type: track.cover_mime_type });
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse track", 500) : error;
    }
}


/*========*/
/* INSERT */
/*========*/
/**
 * Create a token opening the music files of a user for STREAM_TOKEN_DURATION (12 hours by default).
 * @param userId The ID of the user.
 * @returns The token, and the time it expires.
 * @throws AppError if there is an issue creating the token.
 */
export function insertStreamToken(userId: number): StreamToken {
    try {
        const streamToken = StreamTokens.createStreamToken(userId, AppConfig.stream_signing_key, AppConfig.stream_token_duration);

        return StreamTokensSchema.parse(streamToken);
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse stream token", 500) : error;
    }
}



/*===========*/
/* UTILITIES */
/*===========*/
/**
 * Get a track of a user whose music file the server holds.
 * @param userId The ID of the user.
 * @param fingerprint The fingerprint of the track.
 * @returns The type of the music file and of its cover.
 * @throws AppError 404 if the server holds no file for this track.
 */
async function selectStreamableTrack(userId: number, fingerprint: string): Promise<StreamableTrack> {
    const track = await StreamsRepository.selectStreamableTrack(userId, fingerprint);
    if (track === null) throw new AppError("No music file found", 404);

    return StreamableTracksSchema.parse(track);
}
