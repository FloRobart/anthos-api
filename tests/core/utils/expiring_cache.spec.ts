import { ExpiringCache } from '../../../src/core/utils/expiring_cache';



const TIME_TO_LIVE = 60 * 1000;
const NOW = 1_000_000;



/**
 * Expiring cache tests
 */
describe('Expiring cache tests', () => {
    it('Keeps a value for its time to live, then forgets it', () => {
        const cache = new ExpiringCache<string>(TIME_TO_LIVE, 10);

        cache.set('key', 'value', NOW);

        expect(cache.get('key', NOW + TIME_TO_LIVE - 1)).toBe('value');
        expect(cache.get('key', NOW + TIME_TO_LIVE)).toBeUndefined();
        expect(cache.get('key', NOW)).toBeUndefined();
    });


    it('Forgets the value added the longest ago once full', () => {
        const cache = new ExpiringCache<string>(TIME_TO_LIVE, 2);

        cache.set('first', '1', NOW);
        cache.set('second', '2', NOW);
        cache.set('third', '3', NOW);

        expect(cache.get('first', NOW)).toBeUndefined();
        expect(cache.get('second', NOW)).toBe('2');
        expect(cache.get('third', NOW)).toBe('3');
    });


    it('Moves a key set again to the end of the order, with a new time to live', () => {
        const cache = new ExpiringCache<string>(TIME_TO_LIVE, 2);

        cache.set('first', '1', NOW);
        cache.set('second', '2', NOW);
        cache.set('first', 'one', NOW + 1000);
        cache.set('third', '3', NOW + 1000);

        expect(cache.get('second', NOW + 1000)).toBeUndefined();
        expect(cache.get('first', NOW + TIME_TO_LIVE + 500)).toBe('one');
    });
});
