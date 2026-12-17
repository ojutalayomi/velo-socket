import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canAnnounce } from '../announceRules.js';

test('an admin can announce', () => {
  assert.equal(canAnnounce({ isAdmin: true, isMember: true }), true);
});

test('someone who just left can announce that they left', () => {
  assert.equal(canAnnounce({ isAdmin: false, isMember: false }), true);
});

test('a regular member cannot announce', () => {
  assert.equal(canAnnounce({ isAdmin: false, isMember: true }), false);
});
