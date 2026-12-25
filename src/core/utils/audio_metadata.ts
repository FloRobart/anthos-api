import { parseFile, type IAudioMetadata, type IPicture } from 'music-metadata';



/* Longest texts kept from the tags: the size of the columns of the database */
const LONG_TAG_MAX_LENGTH = 500;
const GENRE_MAX_LENGTH = 200;

/* Largest number of a track or a disc, and latest year: the limits of a SMALLINT column, and of a calendar */
const SMALL_INTEGER_MAX = 32767;
const RELEASE_YEAR_MAX = 9999;

/* Largest cover kept: a bigger picture is ignored, the application then draws the default cover */
const MAX_COVER_BYTES = 8 * 1024 * 1024;

/* Types of picture every browser and Android show as they are */
const SUPPORTED_COVER_MIME_TYPES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/* Type of the picture of a front cover, in the tags of the files */
const FRONT_COVER_PICTURE_TYPE = "Cover (front)";

const MILLISECONDS_PER_SECOND = 1000;



/**
 * Cover of a music file, read from its tags.
 */
export type AudioCover = {
    mime_type: string;
    data: Buffer;
};

/**
 * What the tags of a music file tell. A tag the file does not have is null.
 */
export type AudioMetadata = {
    title: string | null;
    artist: string | null;
    album: string | null;
    album_artist: string | null;
    genre: string | null;
    release_year: number | null;
    track_number: number | null;
    disc_number: number | null;
    duration_ms: number;
    cover: AudioCover | null;
};



/**
 * Reads the tags and the duration of a music file.
 * The whole file may be read: the exact duration of an MP3 without header is only known by counting its frames.
 * @param filePath The path of the file
 * @returns What the tags tell, or null when the file is not a music file that can be read
 */
export async function readAudioMetadata(filePath: string): Promise<AudioMetadata | null> {
    const metadata = await parseAudioFile(filePath);
    const durationSeconds = metadata?.format.duration ?? 0;

    /* A file without duration cannot be played: it is not a music file, whatever its extension */
    if (!metadata || !(durationSeconds > 0)) return null;

    const tags = metadata.common;
    return {
        title: cleanTagText(tags.title, LONG_TAG_MAX_LENGTH),
        artist: cleanTagText(tags.artist, LONG_TAG_MAX_LENGTH),
        album: cleanTagText(tags.album, LONG_TAG_MAX_LENGTH),
        album_artist: cleanTagText(tags.albumArtist, LONG_TAG_MAX_LENGTH),
        genre: cleanTagText(tags.genres?.[0], GENRE_MAX_LENGTH),
        release_year: cleanTagNumber(tags.year, RELEASE_YEAR_MAX),
        track_number: cleanTagNumber(tags.trackNumber, SMALL_INTEGER_MAX),
        disc_number: cleanTagNumber(tags.discNumber, SMALL_INTEGER_MAX),
        duration_ms: Math.round(durationSeconds * MILLISECONDS_PER_SECOND),
        cover: selectCover(tags.picture ?? []),
    };
}



/**
 * Parses a music file, without letting an unreadable file throw.
 * @param filePath The path of the file
 * @returns The tags and the format of the file, or null when the file cannot be parsed
 */
async function parseAudioFile(filePath: string): Promise<IAudioMetadata | null> {
    try {
        return await parseFile(filePath, { duration: true });
    } catch (error) {
        return null;
    }
}

/**
 * Cleans the text of a tag: without surrounding spaces, and cut to the size of its column.
 * @param text The text of the tag
 * @param maxLength The longest text kept
 * @returns The cleaned text, or null when the tag is missing or blank
 */
function cleanTagText(text: string | undefined, maxLength: number): string | null {
    const cleanedText = text?.trim().slice(0, maxLength).trim();

    return cleanedText ? cleanedText : null;
}

/**
 * Cleans the number of a tag (a year, the number of a track or of a disc).
 * @param value The number of the tag
 * @param maxValue The largest number kept
 * @returns The number, or null when the tag is missing or is not a positive integer up to maxValue
 */
function cleanTagNumber(value: number | undefined, maxValue: number): number | null {
    if (value === undefined || !Number.isInteger(value)) return null;

    return value >= 1 && value <= maxValue ? value : null;
}

/**
 * Selects the cover of a music file among the pictures of its tags: the front cover when there is one, otherwise
 * the first picture. A picture of an unknown type, or too big, is not kept.
 * @param pictures The pictures of the tags
 * @returns The cover, or null when no picture can be kept
 */
function selectCover(pictures: IPicture[]): AudioCover | null {
    const picture = pictures.find((candidate) => candidate.type === FRONT_COVER_PICTURE_TYPE) ?? pictures[0];
    if (!picture) return null;

    const mimeType = picture.format.toLowerCase();
    if (!SUPPORTED_COVER_MIME_TYPES.has(mimeType) || picture.data.length > MAX_COVER_BYTES) return null;

    return { mime_type: mimeType, data: Buffer.from(picture.data) };
}
