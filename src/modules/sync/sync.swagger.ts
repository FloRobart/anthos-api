/*========*/
/* SELECT */
/*========*/
/**
 * @swagger
 * components:
 *   schemas:
 *     SyncPlaylists:
 *       type: object
 *       required:
 *         - id
 *         - name
 *         - is_favorites
 *         - modified_at
 *         - is_deleted
 *         - sync_version
 *       properties:
 *         id:
 *           type: string
 *           description: UUID created by the device. The favourites are 00000000-0000-4000-8000-000000000001 for every user.
 *           example: "0f8fad5b-d9cb-469f-a165-70867728950e"
 *         name:
 *           type: string
 *           example: "Road trip"
 *         is_favorites:
 *           type: boolean
 *           example: false
 *         modified_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000Z"
 *         is_deleted:
 *           type: boolean
 *           example: false
 *         sync_version:
 *           type: integer
 *           example: 1235
 *
 *     SyncPlaylistEntries:
 *       type: object
 *       required:
 *         - playlist_id
 *         - track_fingerprint
 *         - sort_position
 *         - modified_at
 *         - is_deleted
 *         - sync_version
 *       properties:
 *         playlist_id:
 *           type: string
 *           example: "0f8fad5b-d9cb-469f-a165-70867728950e"
 *         track_fingerprint:
 *           type: string
 *           example: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
 *         sort_position:
 *           type: number
 *           description: Position of the track in the playlist. A track moved between two others takes a position between theirs.
 *           example: 1.5
 *         modified_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000Z"
 *         is_deleted:
 *           type: boolean
 *           example: false
 *         sync_version:
 *           type: integer
 *           example: 1236
 *
 *     SyncChanges:
 *       type: object
 *       required:
 *         - tracks
 *         - playlists
 *         - playlist_entries
 *         - cursor
 *         - has_more
 *       properties:
 *         tracks:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Tracks'
 *         playlists:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SyncPlaylists'
 *         playlist_entries:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/SyncPlaylistEntries'
 *         cursor:
 *           type: integer
 *           description: Version to give back as `since` to get the next page
 *           example: 1236
 *         has_more:
 *           type: boolean
 *           description: Whether rows follow this page
 *           example: false
 */


/*========*/
/* UPSERT */
/*========*/
/**
 * @swagger
 * components:
 *   schemas:
 *     SyncTrackChanges:
 *       type: object
 *       description: A track changed on a device. Its metadata only counts when the server does not know the track yet. A change of frequency, or of deletion, comes with the time it was made.
 *       required:
 *         - fingerprint
 *         - title
 *         - duration_ms
 *         - file_size
 *         - file_extension
 *       properties:
 *         fingerprint:
 *           type: string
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
 *         file_extension:
 *           type: string
 *           description: One of mp3, flac, ogg, oga, opus, m4a, aac, wav, webm
 *           example: "mp3"
 *         weight_level:
 *           type: integer
 *           minimum: -10
 *           maximum: 20
 *           description: Frequency of the track in the random playback. Sent with weight_changed_at.
 *           example: 3
 *         weight_changed_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000+01:00"
 *         play_count_delta:
 *           type: integer
 *           minimum: 0
 *           description: Plays counted on the device since its last synchronisation
 *           example: 2
 *         last_played_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000+01:00"
 *         is_deleted:
 *           type: boolean
 *           description: Whether the track was deleted from the library, or restored. Sent with deletion_changed_at.
 *           example: false
 *         deletion_changed_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000+01:00"
 *
 *     SyncPlaylistChanges:
 *       type: object
 *       required:
 *         - id
 *         - name
 *         - modified_at
 *         - is_deleted
 *       properties:
 *         id:
 *           type: string
 *           example: "0f8fad5b-d9cb-469f-a165-70867728950e"
 *         name:
 *           type: string
 *           example: "Road trip"
 *         modified_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000+01:00"
 *         is_deleted:
 *           type: boolean
 *           description: Ignored for the favourites, which can never be deleted
 *           example: false
 *
 *     SyncPlaylistEntryChanges:
 *       type: object
 *       required:
 *         - playlist_id
 *         - track_fingerprint
 *         - sort_position
 *         - modified_at
 *         - is_deleted
 *       properties:
 *         playlist_id:
 *           type: string
 *           example: "0f8fad5b-d9cb-469f-a165-70867728950e"
 *         track_fingerprint:
 *           type: string
 *           example: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
 *         sort_position:
 *           type: number
 *           example: 1.5
 *         modified_at:
 *           type: string
 *           example: "2026-12-12T10:00:00.000+01:00"
 *         is_deleted:
 *           type: boolean
 *           example: false
 *
 *     SyncChangesBody:
 *       type: object
 *       properties:
 *         tracks:
 *           type: array
 *           maxItems: 500
 *           items:
 *             $ref: '#/components/schemas/SyncTrackChanges'
 *         playlists:
 *           type: array
 *           maxItems: 500
 *           items:
 *             $ref: '#/components/schemas/SyncPlaylistChanges'
 *         playlist_entries:
 *           type: array
 *           maxItems: 2000
 *           items:
 *             $ref: '#/components/schemas/SyncPlaylistEntryChanges'
 *
 *     SyncAppliedChanges:
 *       type: object
 *       required:
 *         - tracks
 *         - playlists
 *         - playlist_entries
 *       properties:
 *         tracks:
 *           type: integer
 *           example: 12
 *         playlists:
 *           type: integer
 *           example: 1
 *         playlist_entries:
 *           type: integer
 *           example: 30
 */
