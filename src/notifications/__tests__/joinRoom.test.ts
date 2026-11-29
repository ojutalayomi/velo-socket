import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkJoinRoom, distinctMembers, MAX_LEGACY_ROOMS } from '../../lib/joinRoom.js';

const none = new Set<string>();

test('a plain room name is accepted', () => {
  for (const room of ['abc', 'call_123_abc', 'Room-1', 'a'.repeat(64)]) {
    assert.deepEqual(checkJoinRoom(room, none), { ok: true, room });
  }
});

test('private room prefixes are refused', () => {
  for (const room of ['user:1', 'group:1', 'callu:1']) {
    assert.deepEqual(checkJoinRoom(room, none), { ok: false, reason: 'reserved' });
  }
});

test('anything that is not a short plain name is refused', () => {
  for (const room of ['', 'a'.repeat(65), 'has space', 'a:b', 'a/b', 'émile', '<x>', '\n', 'USER:1x'.concat('\u0000')]) {
    assert.equal(checkJoinRoom(room, none).ok, false, JSON.stringify(room));
  }
  for (const room of [undefined, null, 5, {}, ['a'], true]) {
    assert.deepEqual(checkJoinRoom(room, none), { ok: false, reason: 'not-a-string' });
  }
});

test('one connection can only hold a limited number of these rooms', () => {
  const full = new Set(Array.from({ length: MAX_LEGACY_ROOMS }, (_, i) => `r${i}`));
  assert.deepEqual(checkJoinRoom('another', full), { ok: false, reason: 'too-many' });
});

test('joining a room it is already in is fine, even at the limit', () => {
  const full = new Set(Array.from({ length: MAX_LEGACY_ROOMS }, (_, i) => `r${i}`));
  assert.deepEqual(checkJoinRoom('r3', full), { ok: true, room: 'r3' });
});

test('members are counted as people, not tabs', () => {
  assert.equal(distinctMembers([]), 0);
  assert.equal(distinctMembers([{ data: { userId: 'u1' } }, { data: { userId: 'u1' } }]), 1);
  assert.equal(distinctMembers([{ data: { userId: 'u1' } }, { data: { userId: 'u2' } }]), 2);
});

test('a connection with no recorded user is not counted as someone', () => {
  assert.equal(distinctMembers([{ data: {} }, { data: { userId: '' } }, { data: { userId: 5 } }, {}]), 0);
  assert.equal(distinctMembers([{ data: {} }, { data: { userId: 'u1' } }]), 1);
});
