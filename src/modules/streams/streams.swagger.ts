/*========*/
/* INSERT */
/*========*/
/**
 * @swagger
 * components:
 *   schemas:
 *     StreamTokens:
 *       type: object
 *       description: Token opening the music files of a user, to put in their URL (?token=...)
 *       required:
 *         - token
 *         - expires_at
 *       properties:
 *         token:
 *           type: string
 *           example: "42.1765540800.dGhpcy1pcy1hLWZha2Utc2lnbmF0dXJlLWV4YW1wbGU"
 *         expires_at:
 *           type: string
 *           example: "2026-12-12T22:00:00.000Z"
 */
