import { Request, Response, NextFunction } from 'express';
import * as StorageService from './storage.service';



/*========*/
/* SELECT */
/*========*/
/**
 * Get what the music files of a user weigh on the server, and what they can weigh at most.
 * @param req.body.user The user object containing the user ID.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const selectStorageUsage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;

        const usage = await StorageService.selectStorageUsage(userId);
        res.status(200).json(usage);
    } catch (error) {
        next(error);
    }
};


/*========*/
/* DELETE */
/*========*/
/**
 * Delete every piece of data of a user, music files included.
 * @param req.body.user The user object containing the user ID.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const deleteStorage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;

        const deletion = await StorageService.deleteStorage(userId);
        res.status(200).json(deletion);
    } catch (error) {
        next(error);
    }
};
