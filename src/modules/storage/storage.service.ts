import { ZodError } from 'zod';
import AppConfig from '../../config/AppConfig';
import { AppError } from '../../core/models/AppError.model';
import { Database } from '../../core/models/Database.model';
import { deleteUserFiles } from '../../core/utils/track_storage';
import * as StorageRepository from './storage.repository';
import { StorageDeletionsSchema, StorageUsagesSchema } from './storage.schema';
import { StorageDeletion, StorageUsage } from './storage.types';



/*========*/
/* SELECT */
/*========*/
/**
 * Get what the music files of a user weigh on the server, and what they can weigh at most.
 * @param userId The ID of the user.
 * @returns The bytes used, the quota, and the number of tracks.
 * @throws AppError if there is an issue weighing the files.
 */
export async function selectStorageUsage(userId: number): Promise<StorageUsage> {
    try {
        const usage = await StorageRepository.selectStorageUsage(userId);

        return StorageUsagesSchema.parse({ ...usage, quota_bytes: AppConfig.max_account_storage_bytes });
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse storage usage", 500) : error;
    }
}


/*========*/
/* DELETE */
/*========*/
/**
 * Delete every piece of data of a user: the tracks, the playlists, and the music files. The application calls it
 * before it deletes the account of the user on the authentication server, which never tells this API.
 * The files are deleted in the transaction: when it fails after them, the rows stay, and a second call deletes them.
 * @param userId The ID of the user.
 * @returns The number of rows deleted from each table.
 * @throws AppError if there is an issue deleting the data.
 */
export async function deleteStorage(userId: number): Promise<StorageDeletion> {
    try {
        const deletion = await Database.userTransaction(userId, async (execute) => {
            const deletedRows = await StorageRepository.deleteRowsOfUser(execute, userId);
            await deleteUserFiles(userId);

            return deletedRows;
        });

        return StorageDeletionsSchema.parse(deletion);
    } catch (error) {
        throw (error instanceof ZodError) ? new AppError("Failed to parse deletion (data deleted successfully)", 500) : error;
    }
}
