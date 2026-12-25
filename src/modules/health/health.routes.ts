import { Router } from "express";
import * as HealthController from "./health.controller";



const router = Router();



/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * /health:
 *   get:
 *     tags:
 *       - Health
 *     summary: Tell whether the API can serve requests
 *     description: Check that the API and its database answer, and that the storage of the music files can be written in. Used by the health check of the container, without any authentication. GET / only tells that the server is running, whatever the state of the database and of the storage.
 *     responses:
 *       200:
 *         description: The API, its database and its storage answer
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Health'
 *       429:
 *         description: Too many requests. The IP address exceeded its number of requests.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/error429'
 *       503:
 *         description: Service unavailable. The database does not answer, or the storage cannot be written in.
 *         content:
 *           application/json:
 *             schema:
 *               type: string
 *               example: "Service unavailable: the database does not answer"
 */
router.get('/', HealthController.selectHealth);



export default router;
