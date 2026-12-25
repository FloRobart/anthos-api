import { Router } from "express";
import * as StreamsController from "./streams.controller";
import { authorizationValidator } from "../../core/middlewares/validators/auth_validator.middleware";
import { paramsValidator } from "../../core/middlewares/validators/params_query_validator.middleware";
import { streamTokenValidator } from "../../core/middlewares/validators/stream_token_validator.middleware";
import { streamConcurrencyLimiter, userStreamConcurrencyLimiter } from "../../core/middlewares/concurrency_limiter.middleware";
import { StreamsFingerprintParamsSchema } from "./streams.schema";



/* Mounted before the authorization middleware of the application: the files are opened by a stream token, which a
   browser can put in the URL of an audio element, and only the creation of a token asks for the Authorization header */
const router = Router();



/*========*/
/* INSERT */
/*========*/
/**
 * @swagger
 * /streams/tokens:
 *   post:
 *     tags:
 *       - Streams
 *     summary: Create a token opening the music files of the authenticated user
 *     description: Create a stream token, valid for STREAM_TOKEN_DURATION (12 hours by default). A browser cannot add an Authorization header to the request of an audio element, the token goes in the URL of the files instead (?token=...). It opens every music file and every cover of the user, and nothing else. The client asks a new one before the current one expires.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: The token, and the time it expires
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StreamTokens'
 *       401:
 *         description: Unauthorized access.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error401'
 *       429:
 *         description: Too many requests. The IP address exceeded its number of requests.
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
 */
router.post('/tokens', authorizationValidator, StreamsController.insertStreamToken);


/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * /streams/{fingerprint}:
 *   get:
 *     tags:
 *       - Streams
 *     summary: Download or play the music file of a track
 *     description: Send the music file of a track of the user of the stream token, as it was received. A Range header asks a part of its bytes, sent with a 206. The bytes of a fingerprint never change, the browser may keep them in its cache (Cache-Control private, immutable). A deleted track, or one whose file was never received, answers 404.
 *     security:
 *       - streamToken: []
 *     parameters:
 *       - in: path
 *         name: fingerprint
 *         required: true
 *         schema:
 *           type: string
 *           example: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
 *       - in: header
 *         name: Range
 *         required: false
 *         description: A range of bytes of the file
 *         schema:
 *           type: string
 *           example: "bytes=0-1048575"
 *     responses:
 *       200:
 *         description: The whole music file
 *         content:
 *           audio/*:
 *             schema:
 *               type: string
 *               format: binary
 *       206:
 *         description: The range of bytes asked, described by the Content-Range header
 *         content:
 *           audio/*:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: Bad request. The fingerprint is invalid.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error400'
 *       401:
 *         description: Unauthorized access. The stream token is missing, forged or expired.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error401'
 *       404:
 *         description: Not found. The server holds no music file for this track.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error404'
 *       416:
 *         description: Range not satisfiable. The range asked lies beyond the end of the file.
 *       429:
 *         description: Too many requests. The IP address exceeded its number of requests, or the user already has the maximum number of streams in progress.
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
 *         description: Service unavailable. Too many streams are already in progress, try again after the number of seconds given by the Retry-After header.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error503'
 */
router.get('/:fingerprint', streamTokenValidator, userStreamConcurrencyLimiter, streamConcurrencyLimiter, paramsValidator(StreamsFingerprintParamsSchema), StreamsController.selectTrackFile);


/**
 * @swagger
 * /streams/{fingerprint}/cover:
 *   get:
 *     tags:
 *       - Streams
 *     summary: Download the cover of a track
 *     description: Send the cover of a track of the user of the stream token, read from the tags of its music file (has_cover of the track). It may be kept in the cache of the browser, like the music file.
 *     security:
 *       - streamToken: []
 *     parameters:
 *       - in: path
 *         name: fingerprint
 *         required: true
 *         schema:
 *           type: string
 *           example: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
 *     responses:
 *       200:
 *         description: The cover
 *         content:
 *           image/*:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: Bad request. The fingerprint is invalid.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error400'
 *       401:
 *         description: Unauthorized access. The stream token is missing, forged or expired.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error401'
 *       404:
 *         description: Not found. The server holds no music file for this track, or its file has no cover.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error404'
 *       500:
 *         description: Internal server error. Please create an issue on Github
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error500'
 */
router.get('/:fingerprint/cover', streamTokenValidator, paramsValidator(StreamsFingerprintParamsSchema), StreamsController.selectCoverFile);



export default router;
