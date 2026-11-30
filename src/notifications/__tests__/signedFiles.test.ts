import test from 'node:test';
import assert from 'node:assert/strict';

process.env.AWS_ACCESSKEY = 'AKIADUMMYDUMMYDUMMY';
process.env.AWS_SECRETKEY = 'dummy';

import { signAttachments, signChatFileUrl, signingWindowStart, keyOfAttachment, SIGN_WINDOW_MS, LINK_LIFETIME_SECONDS } from '../../lib/signedFiles.js';

const T0 = Date.UTC(2026, 0, 1, 3, 30);

test('the same file gets the identical link anywhere inside a window', async () => {
  const a = await signChatFileUrl('a/b.png', T0);
  const b = await signChatFileUrl('a/b.png', T0 + 5 * 60 * 60 * 1000);
  assert.equal(a, b);
});

test('the link changes in the next window and differs per file', async () => {
  const a = await signChatFileUrl('a/b.png', T0);
  assert.notEqual(a, await signChatFileUrl('a/b.png', T0 + SIGN_WINDOW_MS));
  assert.notEqual(a, await signChatFileUrl('a/c.png', T0));
});

test('a link is signed, from the window start, and lives for three windows', async () => {
  const url = new URL(await signChatFileUrl('a/b.png', T0));
  assert.equal(url.searchParams.get('X-Amz-Date'), '20260101T000000Z');
  assert.equal(url.searchParams.get('X-Amz-Expires'), String(LINK_LIFETIME_SECONDS));
  assert.ok(url.searchParams.get('X-Amz-Signature'));
  assert.equal(signingWindowStart(T0).toISOString(), '2026-01-01T00:00:00.000Z');
});

test('a link issued at the end of a window still has more than a day left', () => {
  const end = signingWindowStart(T0).getTime() + SIGN_WINDOW_MS - 1;
  const validUntil = signingWindowStart(T0).getTime() + LINK_LIFETIME_SECONDS * 1000;
  assert.ok(validUntil - end > 24 * 60 * 60 * 1000 - 1);
});

test('signAttachments signs by key, keeps failed uploads empty and does not mutate input', async () => {
  const input = [
    { key: 'k1', url: 'https://files-for-chat.s3.amazonaws.com/k1', name: 'one' },
    { key: 'k2', url: '', name: 'failed' },
    { url: 'https://files-for-chat.s3.amazonaws.com/old%20name.png', name: 'legacy' },
  ];
  const out = await signAttachments(input, T0);
  assert.match(out[0].url, /X-Amz-Signature=/);
  assert.equal(out[1].url, '');
  assert.match(out[2].url, /old%20name\.png\?/);
  assert.equal(input[0].url, 'https://files-for-chat.s3.amazonaws.com/k1');
  assert.equal(keyOfAttachment(input[2]), 'old name.png');
});
