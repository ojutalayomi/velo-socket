import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Db } from 'mongodb';

import { deletableMediaKeys, mediaKeyOwner, postMediaKey, sanitizePostMedia } from '../../lib/postMedia.js';

const HOST = 'https://post-s.s3.us-east-1.amazonaws.com';
const ALICE = '64b7f0c2a1b2c3d4e5f60718';
const BOB = '64b7f0c2a1b2c3d4e5f60999';
const aliceFile = `${HOST}/2026/11/28/${ALICE}/photo-ab12cd34.png`;
const bobFile = `${HOST}/2026/11/28/${BOB}/bob-ff00ff00.png`;
const legacyFile = `${HOST}/2025/8/10/20250810_192936.jpg-912`;

/** A Db whose collections hold the given posts; only findOne({Image, PostID:{$ne}}) is needed. */
function fakeDb(rows: { collection: string; PostID: string; Image: string[] }[]): Db {
  return {
    collection: (name: string) => ({
      findOne: async (filter: { Image: string; PostID: { $ne: string } }) =>
        rows.find((r) => r.collection === name && r.Image.includes(filter.Image) && r.PostID !== filter.PostID.$ne) ?? null,
    }),
  } as unknown as Db;
}

test('postMediaKey accepts only https links to the post bucket', () => {
  assert.equal(postMediaKey(aliceFile), `2026/11/28/${ALICE}/photo-ab12cd34.png`);
  assert.equal(postMediaKey(legacyFile), '2025/8/10/20250810_192936.jpg-912');
  assert.equal(postMediaKey(`${HOST}/a%20b/c%23d.png`), 'a b/c#d.png');
  for (const bad of [
    '2026/11/28/someone-elses-key.png', // a bare key, the attack on the old delete
    'http://post-s.s3.us-east-1.amazonaws.com/a/b.png',
    'https://other-bucket.s3.us-east-1.amazonaws.com/a/b.png',
    'https://post-s.s3.us-east-1.amazonaws.com.evil.com/a/b.png',
    'https://evil.com/post-s.s3.us-east-1.amazonaws.com/a/b.png',
    'https://user:pw@post-s.s3.us-east-1.amazonaws.com/a.png',
    'https://post-s.s3.us-east-1.amazonaws.com:8443/a.png',
    `${HOST}/`,
    `${HOST}/a/../b.png`,
    `${HOST}/a/%2e%2e/b.png`,
    `${HOST}/a%00b.png`,
    `${HOST}/a.png?x=1`,
    `${HOST}/a.png#frag`,
    `${HOST}/a%2fb.png`,
    `${HOST}/a%5cb.png`,
    `${HOST}/a\\b.png`,
    `${HOST}/./a.png`,
    `${HOST}/${'a'.repeat(1100)}`,
    'javascript:alert(1)',
    '', 5, null, undefined, {}, [],
  ]) {
    assert.equal(postMediaKey(bad), null, String(bad));
  }
});

test('sanitizePostMedia: absent is none, anything unexpected is refused', () => {
  assert.deepEqual(sanitizePostMedia(undefined), []);
  assert.deepEqual(sanitizePostMedia(null), []);
  assert.deepEqual(sanitizePostMedia([]), []);
  assert.deepEqual(sanitizePostMedia([aliceFile, aliceFile, bobFile]), [aliceFile, bobFile]);
  assert.equal(sanitizePostMedia('x'), null);
  assert.equal(sanitizePostMedia({ 0: aliceFile }), null);
  assert.equal(sanitizePostMedia([aliceFile, 'https://evil.com/x.png']), null);
  assert.equal(sanitizePostMedia([aliceFile, '2026/11/28/key.png']), null);
  assert.equal(sanitizePostMedia(Array.from({ length: 11 }, (_, i) => `${HOST}/2026/11/28/${ALICE}/f${i}.png`)), null);
});

test('mediaKeyOwner reads the uploader only from the owner segment', () => {
  assert.equal(mediaKeyOwner(`2026/11/28/${ALICE}/photo.png`), ALICE);
  assert.equal(mediaKeyOwner('2025/8/10/20250810_192936.jpg-912'), null);
  assert.equal(mediaKeyOwner(`2026/11/28/not-an-id/photo.png`), null);
  assert.equal(mediaKeyOwner(`${ALICE}/photo.png`), null);
});

test('deleting a post removes only its own uploader\'s media', async () => {
  const db = fakeDb([]);
  assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1', Image: [aliceFile] }, ALICE), [
    `2026/11/28/${ALICE}/photo-ab12cd34.png`,
  ]);
});

test('the attack: a post that points at someone else\'s object cannot delete it', async () => {
  const db = fakeDb([{ collection: 'Posts', PostID: 'victim-post', Image: [bobFile] }]);
  // Alice attaches Bob's valid link (or a bare key) to her post, then deletes it.
  assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1', Image: [bobFile] }, ALICE), []);
  assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1', Image: ['2026/11/28/' + BOB + '/bob-ff00ff00.png'] }, ALICE), []);
});

test('legacy objects with no owner in the key are never deleted automatically', async () => {
  assert.deepEqual(await deletableMediaKeys(fakeDb([]), { PostID: 'p1', Image: [legacyFile] }, ALICE), []);
});

test('a file another post still shows is kept', async () => {
  for (const collection of ['Posts', 'Posts_Comments', 'Posts_Shares']) {
    const db = fakeDb([{ collection, PostID: 'other', Image: [aliceFile] }]);
    assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1', Image: [aliceFile] }, ALICE), [], collection);
  }
});

test('copes with a missing, malformed or duplicated Image list', async () => {
  const db = fakeDb([]);
  assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1' }, ALICE), []);
  assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1', Image: 'nope' }, ALICE), []);
  assert.deepEqual(await deletableMediaKeys(db, { PostID: 'p1', Image: [aliceFile, aliceFile, 7, null] }, ALICE), [
    `2026/11/28/${ALICE}/photo-ab12cd34.png`,
  ]);
});
