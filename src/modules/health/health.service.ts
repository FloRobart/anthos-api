import { AppError } from '../../core/models/AppError.model';
import * as logger from '../../core/utils/logger';
import { checkStorageWritable } from '../../core/utils/track_storage';
import * as HealthRepository from './health.repository';



/*========*/
/* SELECT */
/*========*/
/**
 * Check that the API can serve requests: every route needs the database, and the uploads need the storage of the
 * music files. The cause of a failure goes to the logs: the client only learns that the API is unavailable.
 * @throws AppError 503 if the database does not answer, or if the storage cannot be written in.
 */
export async function checkHealth(): Promise<void> {
    try {
        await HealthRepository.pingDatabase();
    } catch (error) {
        throw new AppError("Service unavailable: the database does not answer", 503);
    }

    try {
        await checkStorageWritable();
    } catch (error) {
        logger.error("STORAGE ERROR :", error);
        throw new AppError("Service unavailable: the storage of the music files cannot be written in", 503);
    }
}
