import { FingerprintAccumulator } from '../../../src/core/utils/fingerprint';



/* Expected fingerprints of the test files, computed apart with Python (hashlib): the application computes the same
   ones, from the same test files */
const EXPECTED_FINGERPRINTS_BY_SIZE: Record<number, string> = {
    1000: '75967e3a05d584d9f5b5e4e5b7bd55f6b1da8b2300db31a13d9d67ddaa00a387',
    65536: '66f10c0273c620c85b7ebfcdb03a6b3669e9d8d40ee1863400ab36cb06091fa1',
    131072: 'f4fd38d5e923abf89cb0f5cce5d4ebc9cd6475cfebd09d7cc88e2f73b5ea12ca',
    131073: '5b8966a1906ee4f0d0d778c937609c43c39a910b0c34a036abbd0ed68a3d83ae',
    200000: '84e01709c427c78312b2469f33ae47bc3173a5fe9846d068a46e784c66bc9cd0',
};



/**
 * Fingerprint tests
 */
describe('Fingerprint tests', () => {
    it.each(Object.keys(EXPECTED_FINGERPRINTS_BY_SIZE).map(Number))('Gives the expected fingerprint of a file of %i bytes', (size) => {
        const accumulator = new FingerprintAccumulator();

        accumulator.update(buildTestFile(size));

        expect(accumulator.digest()).toBe(EXPECTED_FINGERPRINTS_BY_SIZE[size]);
        expect(accumulator.size).toBe(size);
    });


    it.each([1, 7, 1000, 65535, 65536, 65537, 100000])('Gives the same fingerprint whatever the size of the chunks (%i bytes)', (chunkSize) => {
        const testFile = buildTestFile(200000);
        const accumulator = new FingerprintAccumulator();

        for (let start = 0; start < testFile.length; start += chunkSize) {
            accumulator.update(testFile.subarray(start, start + chunkSize));
        }

        expect(accumulator.digest()).toBe(EXPECTED_FINGERPRINTS_BY_SIZE[200000]);
    });


    it('Tells apart two files that only differ in the middle of their size', () => {
        const firstFile = buildTestFile(200000);
        const secondFile = Buffer.concat([firstFile.subarray(0, 100000), Buffer.from([0]), firstFile.subarray(100000)]);
        const firstAccumulator = new FingerprintAccumulator();
        const secondAccumulator = new FingerprintAccumulator();

        firstAccumulator.update(firstFile);
        secondAccumulator.update(secondFile);

        expect(firstAccumulator.digest()).not.toBe(secondAccumulator.digest());
    });
});



/*=========*/
/* HELPERS */
/*=========*/
/**
 * Builds a test file whose byte at position i is i modulo 251, a prime number: no chunk repeats another.
 * @param size The size of the file
 * @returns The bytes of the file
 */
function buildTestFile(size: number): Buffer {
    return Buffer.from(Array.from({ length: size }, (_value, index) => index % 251));
}
