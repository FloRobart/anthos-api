/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * components:
 *   schemas:
 *     Tracks:
 *       type: object
 *       description: A track of the library of a user, identified by the fingerprint of its music file. Its file is only sent by the streams.
 *       required:
 *         - fingerprint
 *         - title
 *         - artist
 *         - album
 *         - album_artist
 *         - genre
 *         - release_year
 *         - track_number
 *         - disc_number
 *         - duration_ms
 *         - file_size
 *         - mime_type
 *         - file_extension
 *         - is_uploaded
 *         - has_cover
 *         - weight_level
 *         - weight_changed_at
 *         - play_count
 *         - last_played_at
 *         - is_deleted
 *         - deletion_changed_at
 *         - sync_version
 *       properties:
 *         fingerprint:
 *           type: string
 *           description: SHA-256, in lower case hexadecimal, of the size of the file and of its first and last 64 KiB
 *           example: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
 *         title:
 *           type: string
 *           example: "Intro"
 *         artist:
 *           type: string
 *           nullable: true
 *           example: "The Band"
 *         album:
 *           type: string
 *           nullable: true
 *           example: "First Album"
 *         album_artist:
 *           type: string
 *           nullable: true
 *           example: "The Band"
 *         genre:
 *           type: string
 *           nullable: true
 *           example: "Rock"
 *         release_year:
 *           type: integer
 *           nullable: true
 *           example: 2026
 *         track_number:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         disc_number:
 *           type: integer
 *           nullable: true
 *           example: 1
 *         duration_ms:
 *           type: integer
 *           example: 215000
 *         file_size:
 *           type: integer
 *           example: 5242880
 *         mime_type:
 *           type: string
 *           example: "audio/mpeg"
 *         file_extension:
 *           type: string
 *           description: Extension of the original file, in lower case and without its dot
 *           example: "mp3"
 *         is_uploaded:
 *           type: boolean
 *           description: Whether the server holds the music file, which the streams can then send
 *           example: true
 *         has_cover:
 *           type: boolean
 *           description: Whether the tags of the music file hold a cover, which GET /streams/{fingerprint}/cover sends
 *           example: true
 *         weight_level:
 *           type: integer
 *           description: Frequency of the track in the random playback, from -10 to 20. Each level multiplies the chance of the track by 1.25.
 *           example: 3
 *         weight_changed_at:
 *           type: string
 *           nullable: true
 *           description: Time of the last change of the frequency on a device
 *           example: "2026-12-12T10:00:00.000Z"
 *         play_count:
 *           type: integer
 *           description: Number of plays, counted by every device
 *           example: 42
 *         last_played_at:
 *           type: string
 *           nullable: true
 *           example: "2026-12-12T10:00:00.000Z"
 *         is_deleted:
 *           type: boolean
 *           description: Whether the track was deleted from the library. Its music file is then deleted from the server.
 *           example: false
 *         deletion_changed_at:
 *           type: string
 *           nullable: true
 *           description: Time of the last deletion or restoration on a device
 *           example: null
 *         sync_version:
 *           type: integer
 *           description: Version of the synchronisation of the row, which grows at each change
 *           example: 1234
 */
