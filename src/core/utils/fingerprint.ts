import { createHash } from 'node:crypto';



/* Bytes read at the beginning and at the end of a music file: enough to tell two files apart, while a device
   scanning thousands of files never reads them in whole. The application computes the same fingerprint */
export const FINGERPRINT_SAMPLE_BYTES = 64 * 1024;

/* Bytes of the size of the file, written first: two files that start and end alike but differ in size get
   different fingerprints */
const FILE_SIZE_BYTES = 8;



/**
 * Computes the fingerprint of a music file while its bytes go by, holding only its first and last
 * FINGERPRINT_SAMPLE_BYTES in memory. The fingerprint is the SHA-256, in lower case hexadecimal, of:
 * - the size of the file, as an unsigned 64-bit big-endian integer;
 * - its first FINGERPRINT_SAMPLE_BYTES, or the whole file when it is smaller;
 * - its last FINGERPRINT_SAMPLE_BYTES, or the whole file when it is smaller.
 * @example
 * const accumulator = new FingerprintAccumulator();
 * for await (const chunk of fileStream) accumulator.update(chunk);
 * const fingerprint = accumulator.digest();
 */
export class FingerprintAccumulator {
    private readonly headChunks: Buffer[] = [];
    private headLength = 0;
    private readonly tailChunks: Buffer[] = [];
    private tailLength = 0;
    private totalLength = 0;


    /**
     * The number of bytes given so far: the size of the file once every chunk was given.
     */
    get size(): number {
        return this.totalLength;
    }


    /**
     * Gives the next chunk of the file.
     * @param chunk The bytes following the ones given so far
     */
    update(chunk: Buffer): void {
        this.totalLength += chunk.length;
        this.keepHead(chunk);
        this.keepTail(chunk);
    }


    /**
     * Computes the fingerprint of the bytes given so far.
     * @returns The fingerprint, in lower case hexadecimal
     */
    digest(): string {
        const fileSize = Buffer.alloc(FILE_SIZE_BYTES);
        fileSize.writeBigUInt64BE(BigInt(this.totalLength));

        const head = Buffer.concat(this.headChunks, this.headLength);

        /* A negative start counts from the end, and stops at the beginning of a shorter tail */
        const tail = Buffer.concat(this.tailChunks, this.tailLength).subarray(-FINGERPRINT_SAMPLE_BYTES);

        return createHash('sha256').update(fileSize).update(head).update(tail).digest('hex');
    }


    /**
     * Keeps the part of a chunk that belongs to the first FINGERPRINT_SAMPLE_BYTES of the file.
     * @param chunk The chunk given
     */
    private keepHead(chunk: Buffer): void {
        const missingBytes = FINGERPRINT_SAMPLE_BYTES - this.headLength;
        if (missingBytes <= 0) return;

        const headPart = chunk.subarray(0, missingBytes);
        this.headChunks.push(headPart);
        this.headLength += headPart.length;
    }


    /**
     * Keeps the last chunks of the file, as long as they are needed to hold its last FINGERPRINT_SAMPLE_BYTES.
     * @param chunk The chunk given
     */
    private keepTail(chunk: Buffer): void {
        this.tailChunks.push(chunk);
        this.tailLength += chunk.length;

        while (this.tailLength - this.tailChunks[0].length >= FINGERPRINT_SAMPLE_BYTES) {
            const droppedChunk = this.tailChunks.shift() as Buffer;
            this.tailLength -= droppedChunk.length;
        }
    }
}
