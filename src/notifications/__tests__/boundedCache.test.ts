import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createBoundedCache } from '../../lib/boundedCache.js';

function setup(maxEntries = 3, ttlMs = 1000) {
  let now = 0;
  const cache = createBoundedCache<number>({ ttlMs, maxEntries, clock: () => now });
  return { cache, tick: (ms: number) => (now += ms) };
}

test('returns a value until it expires, and removes it once it has', () => {
  const { cache, tick } = setup();
  cache.set('a', 1);
  tick(999);
  assert.equal(cache.get('a'), 1);
  tick(1);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.size(), 0);
});

test('never holds more than the limit; the oldest go first', () => {
  const { cache } = setup(3);
  for (const key of ['a', 'b', 'c', 'd', 'e']) cache.set(key, 1);
  assert.equal(cache.size(), 3);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('e'), 1);
});

test('refreshing a key makes it the newest', () => {
  const { cache } = setup(2);
  cache.set('a', 1);
  cache.set('b', 1);
  cache.set('a', 2);
  cache.set('c', 1); // pushes out b, not a
  assert.equal(cache.get('a'), 2);
  assert.equal(cache.get('b'), undefined);
});

test('delete removes an entry', () => {
  const { cache } = setup();
  cache.set('a', 1);
  cache.delete('a');
  assert.equal(cache.get('a'), undefined);
});

test('a flood of distinct keys stays at the limit', () => {
  const { cache } = setup(100);
  for (let i = 0; i < 50_000; i++) cache.set(`user${i}`, i);
  assert.equal(cache.size(), 100);
});
