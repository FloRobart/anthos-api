import { z } from "zod";
import { TracksSchema, TracksUploadSchema, TracksUploadedRowSchema } from "./tracks.schema";



/* SELECT */
export type Track = z.infer<typeof TracksSchema>;

/* UPLOAD */
export type TrackUpload = z.infer<typeof TracksUploadSchema>;
export type TrackUploadedRow = z.infer<typeof TracksUploadedRowSchema>;
