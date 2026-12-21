import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULT_SITE_MESSAGE, USER_READ_ONLY_MESSAGE, isWriteEvent, readOnlyReason } from '../readOnly.js';

test('events that create content are writes', () => {
  for (const e of ['chatMessage', 'post', 'addReaction', 'status:create', 'follow', 'call:invite']) {
    assert.equal(isWriteEvent(e), true, e);
  }
});

test('reading, typing and presence are not writes', () => {
  for (const e of ['register', 'typing', 'markRead', 'joinChat', 'activity', 'status:view', 42, undefined]) {
    assert.equal(isWriteEvent(e), false, String(e));
  }
});

test('nothing is refused when neither switch is on', () => {
  assert.equal(readOnlyReason({ site: false, user: false }), null);
});

test('the site switch uses its message, or a default', () => {
  assert.equal(readOnlyReason({ site: true, siteMessage: ' Back at 5 ', user: false }), 'Back at 5');
  assert.equal(readOnlyReason({ site: true, siteMessage: '  ', user: false }), DEFAULT_SITE_MESSAGE);
});

test('an account switch alone gives the account message; the site message wins when both are on', () => {
  assert.equal(readOnlyReason({ site: false, user: true }), USER_READ_ONLY_MESSAGE);
  assert.equal(readOnlyReason({ site: true, user: true }), DEFAULT_SITE_MESSAGE);
});

test('admins are not held by the site switch but are by their own', () => {
  assert.equal(readOnlyReason({ site: true, user: false, admin: true }), null);
  assert.equal(readOnlyReason({ site: true, user: true, admin: true }), USER_READ_ONLY_MESSAGE);
});
