import { Request, Response, NextFunction } from 'express';
import * as TracksService from './tracks.service';
import { TrackUpload } from './tracks.types';



/*========*/
/* UPLOAD */
/*========*/
/**
 * Receive the music file of a track of a user: its fingerprint comes from the URL, its name from the X-File-Name
 * header, its bytes from the body, read chunk by chunk.
 * @param req.body.user The user object containing the user ID.
 * @param req.body.validatedData.params.fingerprint The fingerprint of the track.
 * @param req.body.validatedData.headers The validated headers, with the name of the file.
 * @param req.body.validatedData.upload.size_bytes The size of the file, from the Content-Length header.
 * @param res The response object.
 * @param next The next middleware function.
 */
export const uploadTrackFile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const trackUpload: TrackUpload = {
            user_id: req.body.user.id,
            fingerprint: req.body.validatedData.params.fingerprint,
            file_name: req.body.validatedData.headers["x-file-name"],
            size_bytes: req.body.validatedData.upload.size_bytes,
        };

        const track = await TracksService.uploadTrackFile(trackUpload, req);
        res.status(200).json(track);
    } catch (error) {
        next(error);
    }
};
