import { Request, Response, NextFunction } from 'express';
import * as SyncService from './sync.service';
import { SyncChangesBody, SyncChangesQuery } from './sync.types';



/*========*/
/* SELECT */
/*========*/
/**
 * Get a page of the changes of a user, written after the version the device last received.
 * @param req.body.user The user object containing the user ID.
 * @param req.body.validatedData.query The last version received (since) and the size of the page (limit).
 * @param res The response object.
 * @param next The next middleware function.
 */
export const selectChanges = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;
        const query: SyncChangesQuery = req.body.validatedData.query;

        const changes = await SyncService.selectChanges(userId, query);
        res.status(200).json(changes);
    } catch (error) {
        next(error);
    }
};


/*========*/
/* UPSERT */
/*========*/
/**
 * Apply the changes sent by a device of a user.
 * @param req.body.user The user object containing the user ID.
 * @param req.body.validatedData.body The changes of tracks, playlists and tracks of playlists.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const applyChanges = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId: number = req.body.user.id;
        const changes: SyncChangesBody = req.body.validatedData.body;

        const appliedChanges = await SyncService.applyChanges(userId, changes);
        res.status(200).json(appliedChanges);
    } catch (error) {
        next(error);
    }
};
