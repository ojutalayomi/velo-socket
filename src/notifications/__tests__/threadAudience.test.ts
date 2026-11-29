import assert from 'node:assert/strict';
import { test } from 'node:test';

import { threadAccess } from '../../lib/postAudience.js';

/** A db whose collections hold the given posts and comments, and no follows. */
function fakeDb(rows: { posts?: object[]; comments?: object[] }) {
  const coll = (list: object[] = []) => ({
    findOne: async (q: { PostID: string }) => list.find((r) => (r as { PostID: string }).PostID === q.PostID) ?? null,
    find: () => ({ toArray: async () => [] }),
  });
  return {
    posts: () => coll(rows.posts),
    postsShares: () => coll([]),
    postsComments: () => coll(rows.comments),
    followers: () => coll([]),
  } as never;
}

const root = (Visibility: string, WhoCanComment?: string) => ({ PostID: 'p1', UserId: 'author', Type: 'post', Visibility, WhoCanComment });

test('a reply to a friends-only post inherits friends-only', async () => {
  const access = await threadAccess(fakeDb({ posts: [root('friends', 'friends')] }), root('friends', 'friends'), 'author');
  assert.deepEqual(access.inherited, { Visibility: 'friends', WhoCanComment: 'friends' });
});

test('a reply to a private post inherits private, with replies off', async () => {
  const access = await threadAccess(fakeDb({ posts: [root('me')] }), root('me'), 'author');
  assert.deepEqual(access.inherited, { Visibility: 'me', WhoCanComment: 'none' });
});

test('a reply deep in a thread takes the audience of the post at the top', async () => {
  const comment = { PostID: 'c1', UserId: 'x', Type: 'comment', ParentId: 'p1', Visibility: 'everyone' };
  const access = await threadAccess(fakeDb({ posts: [root('friends', 'friends')], comments: [comment] }), comment, 'author');
  assert.deepEqual(access.inherited, { Visibility: 'friends', WhoCanComment: 'friends' });
});

test('an old "none" post stays public with replies off', async () => {
  const access = await threadAccess(fakeDb({ posts: [root('none', 'none')] }), root('none', 'none'), 'author');
  assert.deepEqual(access.inherited, { Visibility: 'everyone', WhoCanComment: 'none' });
});
