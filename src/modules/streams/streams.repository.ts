import { AppError } from "../../core/models/AppError.model";
import { Database } from "../../core/models/Database.model";
import { StreamableTrack } from "./streams.types";



/*========*/
/* SELECT */
/*========*/
/**
 * Get a track of a user whose music file the server holds: a deleted track, or one whose file was never received,
 * is not found.
 * @param userId The ID of the user.
 * @param fingerprint The fingerprint of the track.
 * @returns The type of the music file and of its cover, or null if the server holds no file for this track.
 * @throws AppError if there is an issue retrieving the track.
 */
export async function selectStreamableTrack(userId: number, fingerprint: string): Promise<StreamableTrack | null> {
    try {
        const query = "SELECT mime_type, cover_mime_type FROM tracks WHERE user_id = $1 AND fingerprint = $2 AND is_uploaded AND NOT is_deleted;";
        const values = [userId, fingerprint];

        const rows = await Database.execute<StreamableTrack>({ text: query, values });
        return rows[0] ?? null;
    } catch (error) {
        throw (error instanceof AppError) ? error : new AppError("Failed to retrieve track", 500);
    }
}
