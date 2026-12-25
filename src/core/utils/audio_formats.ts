/* Music files the API accepts, by extension, with the type they are sent as: the formats that both the browsers
   and Android play. The application scans the files of a device with the same list */
const AUDIO_MIME_TYPES_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
    ["mp3", "audio/mpeg"],
    ["flac", "audio/flac"],
    ["ogg", "audio/ogg"],
    ["oga", "audio/ogg"],
    ["opus", "audio/ogg"],
    ["m4a", "audio/mp4"],
    ["aac", "audio/aac"],
    ["wav", "audio/wav"],
    ["webm", "audio/webm"],
]);



/**
 * Reads the extension of a file name, in lower case.
 * @param fileName The name of the file (example: "Song.MP3")
 * @returns The extension without its dot (example: "mp3"), or an empty string when the name has none
 */
export function readFileExtension(fileName: string): string {
    const dotIndex = fileName.lastIndexOf(".");
    if (dotIndex < 0) return "";

    return fileName.slice(dotIndex + 1).toLowerCase();
}


/**
 * Tells whether the API accepts the music files of an extension.
 * @param extension The extension, in lower case and without its dot (example: "mp3")
 * @returns true if the extension is one of the supported formats
 */
export function isSupportedAudioExtension(extension: string): boolean {
    return AUDIO_MIME_TYPES_BY_EXTENSION.has(extension);
}


/**
 * Gives the type a music file is sent as, from its extension.
 * @param extension The extension, in lower case and without its dot (example: "mp3")
 * @returns The MIME type (example: "audio/mpeg"), or "application/octet-stream" for an unsupported extension
 */
export function getAudioMimeType(extension: string): string {
    return AUDIO_MIME_TYPES_BY_EXTENSION.get(extension) ?? "application/octet-stream";
}
