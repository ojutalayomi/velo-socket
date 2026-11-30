import test from 'node:test';
import assert from 'node:assert/strict';

import { issueViewOnceToken, redeemViewOnceToken, servedContentType, VIEW_ONCE_TOKEN_TTL_SECONDS } from '../../lib/viewOnceToken.js';

function fakeRedis() {
  const store = new Map<string, string>();
  const ttl: number[] = [];
  return {
    ttl,
    set: async (k: string, v: string, _m: 'EX', s: number) => { store.set(k, v); ttl.push(s); return 'OK'; },
    getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v; },
  };
}

test('a token can be redeemed exactly once', async () => {
  const redis = fakeRedis();
  const token = await issueViewOnceToken(redis, { key: 'a/b.png', type: 'image/png' });
  assert.deepEqual(await redeemViewOnceToken(redis, token), { key: 'a/b.png', type: 'image/png' });
  assert.equal(await redeemViewOnceToken(redis, token), null);
});

test('two simultaneous redemptions never both succeed', async () => {
  const redis = fakeRedis();
  const token = await issueViewOnceToken(redis, { key: 'k', type: 'video/mp4' });
  const results = await Promise.all([redeemViewOnceToken(redis, token), redeemViewOnceToken(redis, token)]);
  assert.equal(results.filter(Boolean).length, 1);
});

test('tokens are unique, short lived, and malformed ones never reach redis', async () => {
  const redis = fakeRedis();
  const a = await issueViewOnceToken(redis, { key: 'k', type: '' });
  const b = await issueViewOnceToken(redis, { key: 'k', type: '' });
  assert.notEqual(a, b);
  assert.deepEqual(redis.ttl, [VIEW_ONCE_TOKEN_TTL_SECONDS, VIEW_ONCE_TOKEN_TTL_SECONDS]);
  let called = false;
  const spy = { set: redis.set, getdel: async () => { called = true; return null; } };
  assert.equal(await redeemViewOnceToken(spy, '../etc'), null);
  assert.equal(called, false);
});

test('only media is served with its own type', () => {
  assert.equal(servedContentType('image/png'), 'image/png');
  assert.equal(servedContentType('text/html'), 'application/octet-stream');
  assert.equal(servedContentType('image/svg+xml'), 'application/octet-stream');
  assert.equal(servedContentType(undefined), 'application/octet-stream');
});
