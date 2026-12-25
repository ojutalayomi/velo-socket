import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chunkText, createStreamThrottle } from '../aiStream.js';

test('the throttle passes on at most one update per interval and always the final text', () => {
  let clock = 1000;
  const seen: [string, boolean][] = [];
  const t = createStreamThrottle((text, done) => seen.push([text, done]), 100, () => clock);

  t.push('He');
  clock += 40;
  t.push('Hell'); // too soon: dropped
  clock += 70;
  t.push('Hello'); // 110ms after the first
  clock += 10;
  t.finish('Hello there');

  assert.deepEqual(seen, [
    ['He', false],
    ['Hello', false],
    ['Hello there', true],
  ]);
});

test('the throttle never emits empty text while streaming', () => {
  const seen: string[] = [];
  const t = createStreamThrottle((text) => seen.push(text), 0, () => 0);
  t.push('');
  assert.deepEqual(seen, []);
});

test('chunkText reads the words of a streamed chunk and tolerates odd shapes', () => {
  assert.equal(chunkText({ choices: [{ delta: { content: 'Hi' } }] }), 'Hi');
  assert.equal(chunkText({ choices: [{ delta: { content: [{ text: 'a' }, 'b'] } }] }), 'ab');
  assert.equal(chunkText({ choices: [{ delta: {} }] }), '');
  assert.equal(chunkText({ choices: [] }), '');
  assert.equal(chunkText(null), '');
});
