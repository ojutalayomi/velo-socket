import assert from 'node:assert/strict';
import { test } from 'node:test';

import { forEachLimit } from '../../lib/concurrency.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('never runs more than the limit at once, and runs every item', async () => {
  let running = 0;
  let peak = 0;
  const done: number[] = [];
  await forEachLimit(Array.from({ length: 25 }, (_, i) => i), 4, async (item) => {
    running++;
    peak = Math.max(peak, running);
    await sleep(2);
    running--;
    done.push(item);
  });
  assert.equal(peak, 4);
  assert.equal(done.length, 25);
  assert.equal(new Set(done).size, 25);
});

test('handles an empty list and a limit larger than the list', async () => {
  await forEachLimit([], 10, async () => assert.fail('should not run'));
  const seen: number[] = [];
  await forEachLimit([1, 2], 10, async (n) => void seen.push(n));
  assert.deepEqual(seen.sort(), [1, 2]);
});

test('lets the others finish when one fails, then reports the first failure', async () => {
  const done: number[] = [];
  await assert.rejects(
    forEachLimit([1, 2, 3, 4, 5], 2, async (n) => {
      if (n === 2) throw new Error('boom');
      await sleep(1);
      done.push(n);
    }),
    /boom/
  );
  assert.deepEqual(done.sort(), [1, 3, 4, 5]);
});
