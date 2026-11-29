import assert from 'node:assert/strict';
import { test } from 'node:test';

import { securityHeaders } from '../../lib/httpHeaders.js';

test('every response is unframeable, unsniffable and names no software', () => {
  const headers = new Map<string, string>();
  const removed: string[] = [];
  let called = false;
  securityHeaders({} as never, { setHeader: (k: string, v: string) => headers.set(k, v), removeHeader: (k: string) => removed.push(k) } as never, () => {
    called = true;
  });
  assert.ok(called);
  assert.deepEqual(removed, ['X-Powered-By']);
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('X-Frame-Options'), 'DENY');
  assert.match(headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
  assert.match(headers.get('Strict-Transport-Security') ?? '', /max-age=/);
});
