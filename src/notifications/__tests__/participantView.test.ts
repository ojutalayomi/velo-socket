import assert from 'node:assert/strict';
import { test } from 'node:test';

import { forViewer } from '../../lib/participantView.js';

const row = (userId: string) => ({
  userId, displayPicture: 'p', chatId: 'c', chatType: 'Group',
  unreadCount: 3, favorite: true, pinned: true, deleted: false, archived: true,
  chatSettings: { isMuted: true, wallpaper: 'preset:x' },
});

test("a member's own row is whole and everyone else's loses the private fields", () => {
  const [mine, theirs] = forViewer([row('me'), row('them')], 'me') as Record<string, unknown>[];
  assert.deepEqual(mine, row('me'));
  for (const field of ['chatSettings', 'unreadCount', 'favorite', 'pinned', 'deleted', 'archived']) {
    assert.ok(!(field in theirs), field);
  }
  assert.equal(theirs.userId, 'them');
  assert.equal(theirs.displayPicture, 'p');
});

test('the rows it is given are not changed', () => {
  const rows = [row('them')];
  forViewer(rows, 'me');
  assert.equal(rows[0].chatSettings.isMuted, true);
});
