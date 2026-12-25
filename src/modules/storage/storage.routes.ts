import { Router } from "express";
import * as StorageController from "./storage.controller";



const router = Router();



/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * /storage:
 *   get:
 *     tags:
 *       - Storage
 *     summary: Get what the music files of the authenticated user weigh on the server
 *     description: Get the bytes of the music files the server holds for the user, the most they can weigh (MAX_ACCOUNT_STORAGE_GIBIBYTES, 20 GiB by default), the number of tracks of the library and the number of tracks whose file the server holds.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: What the music files of the user weigh
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StorageUsages'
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
router.get('/', StorageController.selectStorageUsage);


/*========*/
/* DELETE */
/*========*/
/**
 * @swagger
 * /storage:
 *   delete:
 *     tags:
 *       - Storage
 *     summary: Delete every piece of data of the authenticated user
 *     description: Delete the tracks, the playlists and the music files of the user, on the server only. The application calls it before it deletes the account of the user on the authentication server, which never tells this API. The music files stay on the devices.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: The number of rows deleted from each table
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StorageDeletions'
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
router.delete('/', StorageController.deleteStorage);



export default router;
