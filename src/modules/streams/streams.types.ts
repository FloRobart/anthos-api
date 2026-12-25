import { z } from "zod";
import { StreamableTracksSchema, StreamFilesSchema, StreamTokensSchema } from "./streams.schema";



/* SELECT */
export type StreamableTrack = z.infer<typeof StreamableTracksSchema>;
export type StreamFile = z.infer<typeof StreamFilesSchema>;

/* INSERT */
export type StreamToken = z.infer<typeof StreamTokensSchema>;
