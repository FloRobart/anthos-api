/**
 * @swagger
 * components:
 *   schemas:
 *     error400:
 *       type: string
 *       example: "Invalid request data"
 *     error401:
 *       type: string
 *       example: "Invalid Authorization header"
 *     error404:
 *       type: string
 *       example: "No music file found"
 *     error411:
 *       type: string
 *       example: "Content-Length header required"
 *     error413:
 *       type: string
 *       example: "Music file too large"
 *     error415:
 *       type: string
 *       example: "Compressed bodies are not accepted"
 *     error429:
 *       type: object
 *       required:
 *         - error
 *       properties:
 *         error:
 *           type: string
 *           example: "Too many requests, please try again later."
 *     error500:
 *       type: string
 *       example: "Internal Server Error"
 *     error503:
 *       type: object
 *       required:
 *         - error
 *       properties:
 *         error:
 *           type: string
 *           example: "Too many requests in progress, please try again later."
 *     error507:
 *       type: string
 *       example: "The music files of a user cannot weigh more than 20 GiB in total"
 */

/* Security Schemes */
/**
 * @swagger
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *     streamToken:
 *       type: apiKey
 *       in: query
 *       name: token
 *       description: Stream token given by POST /streams/tokens
 */
