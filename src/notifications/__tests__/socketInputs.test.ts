import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEventLimiter } from '../../lib/eventLimiter.js';
import { followParty } from '../../lib/followPayload.js';
import { createdPostType, MAX_CAPTION_LENGTH, planReaction, sanitizeCaption } from '../../lib/postInput.js';

test('a reaction decides its own counter and direction, whatever the client says', () => {
  assert.deepEqual(planReaction('like'), { collection: 'likes', key: 'NoOfLikes', delta: 1, undo: false });
  assert.deepEqual(planReaction('unlike'), { collection: 'likes', key: 'NoOfLikes', delta: -1, undo: true });
  assert.deepEqual(planReaction('bookmark'), { collection: 'bookmarks', key: 'NoOfBookmarks', delta: 1, undo: false });
  assert.deepEqual(planReaction('unbookmark'), { collection: 'bookmarks', key: 'NoOfBookmarks', delta: -1, undo: true });
});

test('anything else is not a reaction', () => {
  for (const bad of ['', 'LIKE', 'likes', 'unlike ', 'NoOfShares', undefined, null, 5, {}, ['like'], 'bookmark\n']) {
    assert.equal(planReaction(bad), null, String(bad));
  }
});

test('captions must be text of a sensible size', () => {
  assert.equal(sanitizeCaption(undefined), '');
  assert.equal(sanitizeCaption('hello'), 'hello');
  assert.equal(sanitizeCaption('a'.repeat(MAX_CAPTION_LENGTH)), 'a'.repeat(MAX_CAPTION_LENGTH));
  assert.equal(sanitizeCaption('a'.repeat(MAX_CAPTION_LENGTH + 1)), null);
  for (const bad of [{ $ne: '' }, ['x'], 7, true]) assert.equal(sanitizeCaption(bad), null);
});

test('only a post or a comment is created over the socket', () => {
  assert.equal(createdPostType('post'), 'post');
  assert.equal(createdPostType('comment'), 'comment');
  for (const bad of ['quote', 'repost', 'Post', '', undefined, null, {}, 1]) assert.equal(createdPostType(bad), null);
});

test('a follow party is an id and a username from the database, nothing the client wrote', () => {
  assert.deepEqual(followParty('u1', { username: 'ada' }), { _id: 'u1', username: 'ada' });
  assert.deepEqual(followParty('u1', null), { _id: 'u1', username: '' });
  assert.deepEqual(followParty('u1', { username: { $ne: 1 } }), { _id: 'u1', username: '' });
});

test('the limiter allows up to the limit in a window, then refuses until it passes', () => {
  const allow = createEventLimiter({ chatMessage: { limit: 3, windowMs: 1000 } }, { limit: 5, windowMs: 1000 });
  assert.deepEqual([1, 2, 3, 4].map(() => allow('chatMessage', 0)), [true, true, true, false]);
  assert.equal(allow('chatMessage', 999), false);
  assert.equal(allow('chatMessage', 1000), true);
});

test('events without a rule share one catch-all allowance, and named events do not use it up', () => {
  const allow = createEventLimiter({ chatMessage: { limit: 1, windowMs: 1000 } }, { limit: 2, windowMs: 1000 });
  assert.equal(allow('typing', 0), true);
  assert.equal(allow('activity', 0), true);
  assert.equal(allow('markRead', 0), false);
  assert.equal(allow('chatMessage', 0), true);
});

import { isBlockedEitherWay, otherMember } from '../../lib/blockRules.js';
import { purgeChatLeftovers } from '../../lib/chatPurge.js';
import { clampTimestamp, MAX_ATTACHMENTS, messageLimitError } from '../../lib/messageInput.js';

test('a message must be text of a sensible size, with a few reasonably sized files', () => {
  assert.equal(messageLimitError('hi', []), null);
  assert.equal(messageLimitError('', undefined), null);
  assert.match(messageLimitError('a'.repeat(20_001), [])!, /too long/);
  assert.match(messageLimitError({ $ne: 1 }, [])!, /too long/);
  assert.match(messageLimitError('x', 'nope')!, /not valid/);
  const file = { name: 'a.png', type: 'image/png', data: [1, 2, 3] };
  assert.equal(messageLimitError('x', [file]), null);
  assert.match(messageLimitError('x', Array(MAX_ATTACHMENTS + 1).fill(file))!, /at most/);
  assert.match(messageLimitError('x', [{ ...file, data: new Array(10 * 1024 * 1024 + 1).fill(0) }])!, /too large/);
  assert.match(messageLimitError('x', [{ name: 5, type: 'a', data: [] }])!, /not valid/);
  assert.match(messageLimitError('x', [null])!, /not valid/);
});

test('a timestamp from the future is brought back to now; an old one is kept', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  assert.equal(clampTimestamp('2030-01-01T00:00:00Z', now), '2026-11-29T12:00:00.000Z');
  assert.equal(clampTimestamp('2026-11-20T10:00:00Z', now), '2026-11-20T10:00:00.000Z');
  assert.equal(clampTimestamp('not a date', now), '2026-11-29T12:00:00.000Z');
  assert.equal(clampTimestamp(undefined, now), '2026-11-29T12:00:00.000Z');
  assert.equal(clampTimestamp({}, now), '2026-11-29T12:00:00.000Z');
});

test('the other person in a chat comes from the roster, and only when there is exactly one', () => {
  assert.equal(otherMember(['a', 'b'], 'a'), 'b');
  assert.equal(otherMember(['a', 'b', 'c'], 'a'), null);
  assert.equal(otherMember(['a'], 'a'), null);
  assert.equal(otherMember(['a', 'a', 'b'], 'a'), 'b');
});

test('a block counts in either direction, and never between a person and themselves', async () => {
  const rows = [{ blockerId: 'x', blockedId: 'y' }];
  const db = {
    blockedUsers: () => ({
      findOne: async (f: { $or: { blockerId: string; blockedId: string }[] }) =>
        rows.find((r) => f.$or.some((c) => c.blockerId === r.blockerId && c.blockedId === r.blockedId)) ?? null,
    }),
  } as never;
  assert.equal(await isBlockedEitherWay(db, 'x', 'y'), true);
  assert.equal(await isBlockedEitherWay(db, 'y', 'x'), true);
  assert.equal(await isBlockedEitherWay(db, 'x', 'z'), false);
  assert.equal(await isBlockedEitherWay(db, 'x', 'x'), false);
});

test('a deleted chat leaves no reactions, invites or settings behind', async () => {
  const calls: [string, unknown][] = [];
  const del = (name: string, count: number) => ({ deleteMany: async (f: unknown) => (calls.push([name, f]), { deletedCount: count }) });
  const db = { chatReactions: () => del('reactions', 2), chatInvites: () => del('invites', 1), chatSettings: () => del('settings', 3) } as never;
  const ids = Array.from({ length: 2500 }, (_, i) => `m${i}`);
  const out = await purgeChatLeftovers(db, 'chat1', ids);
  assert.deepEqual(out, { reactions: 6, invites: 1, settings: 3 });
  assert.equal(calls.filter(([n]) => n === 'reactions').length, 3);
  assert.deepEqual(calls.find(([n]) => n === 'invites')![1], { chatId: 'chat1' });
});

import { callKind } from '../../lib/callRules.js';

test('only a DM or a group can host a call, as stored', () => {
  assert.equal(callKind('DM'), 'DM');
  assert.equal(callKind('Group'), 'Group');
  for (const other of ['Personal', 'Channels', 'dm', undefined, null, {}]) assert.equal(callKind(other), null);
});
