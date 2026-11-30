/**
 * A small in-memory cache that cannot grow without limit: entries expire after `ttlMs` (and are
 * removed when found expired), and when more than `maxEntries` are held the oldest go first.
 * A plain Map that is only ever read for freshness keeps one entry per key forever.
 */
export interface BoundedCache<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
  delete(key: string): void;
  size(): number;
}

export function createBoundedCache<V>(opts: {
  ttlMs: number;
  maxEntries: number;
  clock?: () => number;
}): BoundedCache<V> {
  const clock = opts.clock ?? Date.now;
  const entries = new Map<string, { value: V; expiresAt: number }>();
  return {
    get(key) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (clock() >= hit.expiresAt) {
        entries.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      entries.delete(key); // re-insert so this key counts as the newest
      entries.set(key, { value, expiresAt: clock() + opts.ttlMs });
      while (entries.size > opts.maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
    delete(key) {
      entries.delete(key);
    },
    size() {
      return entries.size;
    },
  };
}
