/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * components:
 *   schemas:
 *     StorageUsages:
 *       type: object
 *       required:
 *         - used_bytes
 *         - quota_bytes
 *         - track_count
 *         - uploaded_track_count
 *       properties:
 *         used_bytes:
 *           type: integer
 *           description: Bytes of the music files the server holds for the user
 *           example: 1073741824
 *         quota_bytes:
 *           type: integer
 *           description: Bytes the music files of a user can weigh at most
 *           example: 21474836480
 *         track_count:
 *           type: integer
 *           description: Tracks of the library, deleted ones apart
 *           example: 250
 *         uploaded_track_count:
 *           type: integer
 *           description: Tracks whose music file the server holds
 *           example: 200
 */


/*========*/
/* DELETE */
/*========*/
/**
 * @swagger
 * components:
 *   schemas:
 *     StorageDeletions:
 *       type: object
 *       required:
 *         - tracks
 *         - playlists
 *         - playlist_entries
 *       properties:
 *         tracks:
 *           type: integer
 *           example: 250
 *         playlists:
 *           type: integer
 *           example: 4
 *         playlist_entries:
 *           type: integer
 *           example: 120
 */
