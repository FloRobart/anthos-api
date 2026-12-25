import { z } from "zod";
import {
    SyncAppliedChangesSchema,
    SyncChangedRowsSchema,
    SyncChangesBodySchema,
    SyncChangesQuerySchema,
    SyncChangesSchema,
    SyncPlaylistChangesSchema,
    SyncPlaylistEntriesSchema,
    SyncPlaylistEntryChangesSchema,
    SyncPlaylistsSchema,
    SyncTrackChangeRowsSchema,
    SyncTrackChangesSchema,
} from "./sync.schema";



/* SELECT */
export type SyncChangesQuery = z.infer<typeof SyncChangesQuerySchema>;
export type SyncPlaylist = z.infer<typeof SyncPlaylistsSchema>;
export type SyncPlaylistEntry = z.infer<typeof SyncPlaylistEntriesSchema>;
export type SyncChangedRows = z.infer<typeof SyncChangedRowsSchema>;
export type SyncChanges = z.infer<typeof SyncChangesSchema>;

/* INSERT */
export type SyncChangesBody = z.infer<typeof SyncChangesBodySchema>;
export type SyncTrackChange = z.infer<typeof SyncTrackChangesSchema>;
export type SyncTrackChangeRow = z.infer<typeof SyncTrackChangeRowsSchema>;
export type SyncPlaylistChange = z.infer<typeof SyncPlaylistChangesSchema>;
export type SyncPlaylistEntryChange = z.infer<typeof SyncPlaylistEntryChangesSchema>;
export type SyncAppliedChanges = z.infer<typeof SyncAppliedChangesSchema>;
