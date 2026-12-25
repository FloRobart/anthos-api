import { Router } from "express";
import * as TracksController from "./tracks.controller";
import { headersValidator } from "../../core/middlewares/validators/headers_validator.middleware";
import { paramsValidator } from "../../core/middlewares/validators/params_query_validator.middleware";
import { audioUploadValidator } from "../../core/middlewares/validators/audio_upload_validator.middleware";
import { userUploadLimiter } from "../../core/middlewares/user_write_limiter.middleware";
import { uploadConcurrencyLimiter, userUploadConcurrencyLimiter } from "../../core/middlewares/concurrency_limiter.middleware";
import { TracksFingerprintParamsSchema, TracksUploadHeadersSchema } from "./tracks.schema";



const router = Router();



/*========*/
/* UPLOAD */
/*========*/
/**
 * @swagger
 * /tracks/{fingerprint}/file:
 *   put:
 *     tags:
 *       - Tracks
 *     summary: Send the music file of a track of the authenticated user
 *     description: Send the bytes of a music file, as they are. The bytes must give the fingerprint of the URL. The API reads the tags of the file (title, artist, album, cover...), which replace the metadata the devices declared, except the tags the file does not have. The track is created when no device declared it yet, and restored when it was deleted. Sending a file the server already holds changes nothing but its tags. The quota and the free space are checked before the body is read.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: fingerprint
 *         required: true
 *         description: SHA-256, in lower case hexadecimal, of the size of the file (unsigned 64-bit big-endian integer), then of its first and last 64 KiB (the whole file when it is smaller).
 *         schema:
 *           type: string
 *           example: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
 *       - in: header
 *         name: X-File-Name
 *         required: true
 *         description: Name of the file on the device, from 1 to 255 characters, with one of the supported extensions (mp3, flac, ogg, oga, opus, m4a, aac, wav, webm), whatever its case. Sent in UTF-8 when it holds accents or another script. Its extension gives the format of the file, and the name without its extension gives the title of a file whose tags have none.
 *         schema:
 *           type: string
 *           example: "01 - Intro.mp3"
 *       - in: header
 *         name: Content-Length
 *         required: true
 *         description: Size of the file, at most MAX_TRACK_FILE_MEBIBYTES (512 MiB by default)
 *         schema:
 *           type: integer
 *           example: 5242880
 *     requestBody:
 *       required: true
 *       content:
 *         audio/*:
 *           schema:
 *             type: string
 *             format: binary
 *         application/octet-stream:
 *           schema:
 *             type: string
 *             format: binary
 *     responses:
 *       200:
 *         description: The track, with the tags of its file
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Tracks'
 *       400:
 *         description: Bad request. The fingerprint or the name is invalid, or the bytes are incomplete or do not match the fingerprint.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error400'
 *       401:
 *         description: Unauthorized access.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error401'
 *       408:
 *         description: Request timeout. The request was not received within REQUEST_TIMEOUT (15 minutes by default), the connection is closed.
 *       411:
 *         description: Length required. The Content-Length header is missing.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error411'
 *       413:
 *         description: Payload too large. The file exceeds MAX_TRACK_FILE_MEBIBYTES (512 MiB by default).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error413'
 *       415:
 *         description: Unsupported media type. The body is compressed (Content-Encoding), is not sent as a music file, or is not a music file the API can read.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error415'
 *       429:
 *         description: Too many requests. The IP address exceeded its number of requests, the user its number of uploads, or the user already has the maximum number of uploads in progress.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error429'
 *       500:
 *         description: Internal server error. Please create an issue on Github
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error500'
 *       503:
 *         description: Service unavailable. Too many uploads are already in progress, try again after the number of seconds given by the Retry-After header.
 *         headers:
 *           Retry-After:
 *             description: Seconds to wait before trying again
 *             schema:
 *               type: integer
 *               example: 1
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error503'
 *       507:
 *         description: Insufficient storage. With this file, the music files of the user would weigh more than MAX_ACCOUNT_STORAGE_GIBIBYTES in total (20 GiB by default), or the disk of the server is full. Nothing changes.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error507'
 */
router.put('/:fingerprint/file', userUploadLimiter, userUploadConcurrencyLimiter, uploadConcurrencyLimiter, paramsValidator(TracksFingerprintParamsSchema), headersValidator(TracksUploadHeadersSchema), audioUploadValidator, TracksController.uploadTrackFile);



export default router;
