import { z } from "zod";
import { StorageDeletionsSchema, StorageUsageRowsSchema, StorageUsagesSchema } from "./storage.schema";



/* SELECT */
export type StorageUsageRow = z.infer<typeof StorageUsageRowsSchema>;
export type StorageUsage = z.infer<typeof StorageUsagesSchema>;

/* DELETE */
export type StorageDeletion = z.infer<typeof StorageDeletionsSchema>;
