import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMembershipCache, createMembershipCheck } from '../../lib/membershipCache.js';

function setup(opts: { ttlMs?: number; maxChats?: number } = {}) {
  let now = 1_000;
  const cache = createMembershipCache({ ...opts, clock: () => now });
  const members = new Set(['c1:alice', 'c1:bob']);
  const lookups: string[] = [];
  const check = createMembershipCheck(cache, async (chatId, userId) => {
    lookups.push(`${chatId}:${userId}`);
    return members.has(`${chatId}:${userId}`);
  });
  return { cache, check, members, lookups, tick: (ms: number) => (now += ms) };
}

test('a member is looked up once, then answered from memory', async () => {
  const { check, lookups } = setup();
  for (let i = 0; i < 50; i++) assert.equal(await check('c1', 'alice'), true);
  assert.equal(lookups.length, 1);
});

test('a non-member is never remembered, so a new member gets in straight away', async () => {
  const { check, members, lookups } = setup();
  assert.equal(await check('c1', 'carol'), false);
  assert.equal(await check('c1', 'carol'), false);
  assert.equal(lookups.length, 2);
  members.add('c1:carol');
  assert.equal(await check('c1', 'carol'), true);
});

test('a "yes" expires, so a removal this server never heard of lasts only one lifetime', async () => {
  const { check, members, lookups, tick } = setup({ ttlMs: 20_000 });
  assert.equal(await check('c1', 'alice'), true);
  members.delete('c1:alice'); // removed by the web app; no event reached us
  tick(19_999);
  assert.equal(await check('c1', 'alice'), true); // still inside the window
  tick(2);
  assert.equal(await check('c1', 'alice'), false);
  assert.equal(lookups.length, 2);
});

test('forget drops one member at once and leaves the others', async () => {
  const { cache, check, members, lookups } = setup();
  await check('c1', 'alice');
  await check('c1', 'bob');
  members.delete('c1:alice');
  cache.forget('c1', 'alice');
  assert.equal(await check('c1', 'alice'), false);
  assert.equal(await check('c1', 'bob'), true);
  assert.equal(lookups.length, 3); // alice, bob, alice again; bob was not re-read
});

test('forgetChat drops everyone in that chat only', async () => {
  const { cache, check, members } = setup();
  members.add('c2:alice');
  await check('c1', 'alice');
  await check('c1', 'bob');
  await check('c2', 'alice');
  cache.forgetChat('c1');
  assert.equal(cache.has('c1', 'alice'), false);
  assert.equal(cache.has('c1', 'bob'), false);
  assert.equal(cache.has('c2', 'alice'), true);
});

test('callers who ask at the same moment share one lookup', async () => {
  const { check, lookups } = setup();
  const answers = await Promise.all(Array.from({ length: 20 }, () => check('c1', 'alice')));
  assert.deepEqual(new Set(answers), new Set([true]));
  assert.equal(lookups.length, 1);
});

test('a failed lookup is not remembered and does not poison later calls', async () => {
  const cache = createMembershipCache();
  let fail = true;
  let calls = 0;
  const check = createMembershipCheck(cache, async () => {
    calls++;
    if (fail) throw new Error('db down');
    return true;
  });
  await assert.rejects(check('c1', 'alice'), /db down/);
  fail = false;
  assert.equal(await check('c1', 'alice'), true);
  assert.equal(calls, 2);
});

test('memory is bounded: the oldest chats are dropped first', async () => {
  const { cache } = setup({ maxChats: 3 });
  for (const chat of ['a', 'b', 'c', 'd']) cache.remember(chat, 'u');
  assert.equal(cache.has('a', 'u'), false);
  for (const chat of ['b', 'c', 'd']) assert.equal(cache.has(chat, 'u'), true);
  assert.equal(cache.size(), 3);
});

test('empty ids are never members', async () => {
  const { check, lookups } = setup();
  assert.equal(await check('', 'alice'), false);
  assert.equal(await check('c1', ''), false);
  assert.equal(lookups.length, 0);
});
