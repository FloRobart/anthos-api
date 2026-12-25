import { Router } from "express";
import * as SyncController from "./sync.controller";
import { bodyValidator } from "../../core/middlewares/validators/body_validator.middleware";
import { queryValidator } from "../../core/middlewares/validators/params_query_validator.middleware";
import { userSyncLimiter } from "../../core/middlewares/user_write_limiter.middleware";
import { SyncChangesBodySchema, SyncChangesQuerySchema } from "./sync.schema";



const router = Router();



/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * /sync/changes:
 *   get:
 *     tags:
 *       - Sync
 *     summary: Get a page of the changes of the authenticated user
 *     description: Get the tracks, playlists and tracks of playlists written after the version the device last received (since), in the order of their versions, at most `limit` rows in all. Give back the cursor as `since` to get the next page, as long as `has_more` is true. Once there is none left, keep the cursor for the next synchronisation. A device that received nothing yet (since = 0) gets no deleted row.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: since
 *         required: false
 *         description: The cursor of the last page received, 0 (the default) for none
 *         schema:
 *           type: integer
 *           minimum: 0
 *           example: 0
 *       - in: query
 *         name: limit
 *         required: false
 *         description: The number of rows of the page, from 1 to 2000 (1000 by default)
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 2000
 *           example: 1000
 *     responses:
 *       200:
 *         description: The page of changes
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SyncChanges'
 *       400:
 *         description: Bad request. The cursor or the size of the page is invalid.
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
router.get('/changes', queryValidator(SyncChangesQuerySchema), SyncController.selectChanges);


/*========*/
/* UPSERT */
/*========*/
/**
 * @swagger
 * /sync/changes:
 *   post:
 *     tags:
 *       - Sync
 *     summary: Send the changes of a device of the authenticated user
 *     description: Apply the tracks, playlists and tracks of playlists changed on a device since its last synchronisation, all at once. For each row, the latest change wins, whatever the order of the synchronisations. The plays add up. A track the server does not know is created with the metadata of the device, which the tags of its file replace once it is sent. A deleted track loses its music file on the server. A track of a playlist the server does not know is skipped. A device sends its changes before it asks for the changes of the others.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/SyncChangesBody'
 *     responses:
 *       200:
 *         description: The number of rows each table took. A change older than the row it targets is skipped.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SyncAppliedChanges'
 *       400:
 *         description: Bad request. The body is invalid.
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
 *       413:
 *         description: Payload too large. The body exceeds 2 MiB, send the changes in several synchronisations.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error413'
 *       415:
 *         description: Unsupported media type. The body is compressed (Content-Encoding).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error415'
 *       429:
 *         description: Too many requests. The IP address exceeded its number of requests, or the user its number of synchronisations.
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
router.post('/changes', userSyncLimiter, bodyValidator(SyncChangesBodySchema), SyncController.applyChanges);



export default router;
