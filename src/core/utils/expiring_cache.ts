/**
 * A value of the cache, with the time it is forgotten.
 */
type CacheEntry<Value> = {
    value: Value;
    expiresAt: number;
};



/**
 * Cache keeping each value for a fixed time, then forgetting it.
 * It holds at most a given number of values: when it is full, the value added the longest ago is forgotten first,
 * so that its memory stays bounded whatever the number of keys.
 * @example
 * const cache = new ExpiringCache<User>(60 * 1000, 10000);
 * cache.set(key, user);
 * const user = cache.get(key); // undefined once 60 seconds have passed
 */
export class ExpiringCache<Value> {
    /* A Map keeps the order of insertion: its first key is the one added the longest ago */
    private readonly entries = new Map<string, CacheEntry<Value>>();


    /**
     * @param timeToLive The time a value is kept, in milliseconds
     * @param maxEntries The number of values kept at most
     */
    constructor(private readonly timeToLive: number, private readonly maxEntries: number) {}


    /**
     * Gets a value, as long as it has not expired.
     * @param key The key of the value
     * @param now The current time, in milliseconds since 1970
     * @returns The value, or undefined if it is unknown or expired
     */
    get(key: string, now: number = Date.now()): Value | undefined {
        const entry = this.entries.get(key);
        if (!entry) return undefined;
        if (entry.expiresAt > now) return entry.value;

        this.entries.delete(key);
        return undefined;
    }


    /**
     * Keeps a value for the time to live of the cache, in place of the previous value of its key.
     * @param key The key of the value
     * @param value The value to keep
     * @param now The current time, in milliseconds since 1970
     */
    set(key: string, value: Value, now: number = Date.now()): void {
        /* Deleted first, so that the key moves to the end of the order of insertion */
        this.entries.delete(key);
        if (this.entries.size >= this.maxEntries) this.forgetOldestEntry();

        this.entries.set(key, { value, expiresAt: now + this.timeToLive });
    }


    /**
     * Forgets the value added the longest ago.
     */
    private forgetOldestEntry(): void {
        const oldestKey = this.entries.keys().next().value;
        if (oldestKey === undefined) return;

        this.entries.delete(oldestKey);
    }
}
