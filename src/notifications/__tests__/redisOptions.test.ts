import assert from 'node:assert/strict';
import { test } from 'node:test';

import { redisOptions } from '../../lib/redisOptions.js';

test('TLS uses REDIS_HOST as the server name when it is set', () => {
  const o = redisOptions('rediss://default:pw@cache.example.com:6379', ' other.example.com ');
  assert.deepEqual(o.tls, { servername: 'other.example.com' });
});

test('TLS falls back to the host in the URL, so the script works with only REDIS_URL set', () => {
  const o = redisOptions('rediss://default:pw@cache.example.com:6379');
  assert.deepEqual(o.tls, { servername: 'cache.example.com' });
});

test('a plain redis:// URL gets no TLS', () => {
  assert.equal(redisOptions('redis://127.0.0.1:6379').tls, undefined);
});

test('keeps the retry settings', () => {
  const o = redisOptions('redis://127.0.0.1:6379');
  assert.equal(o.maxRetriesPerRequest, 10);
  assert.equal(o.retryStrategy?.(3), 3000);
  assert.equal(o.retryStrategy?.(50), 10_000);
});
