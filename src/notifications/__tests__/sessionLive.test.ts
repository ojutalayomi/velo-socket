import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isSessionLive, type TokensLookup } from '../../lib/sessionLive.js';
import { parseRevocation, shouldClose } from '../../lib/revocationTarget.js';

const SID = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);

function lookup(rows: { tokenHash: string; userId: string }[], fail = false) {
  const calls: unknown[] = [];
  const db: TokensLookup = {
    collection: () => ({
      findOne: async (filter) => {
        calls.push(filter);
        if (fail) throw new Error('db down');
        return rows.find((r) => r.tokenHash === filter.tokenHash && r.userId === filter.userId) ?? null;
      },
    }),
  };
  return { db, calls };
}

test('a token whose session row exists is live', async () => {
  assert.equal(await isSessionLive(lookup([{ tokenHash: SID, userId: 'u1' }]).db, { userId: 'u1', sid: SID }), true);
});

test('a token whose session row is gone is not live, however much time it has left', async () => {
  assert.equal(await isSessionLive(lookup([]).db, { userId: 'u1', sid: SID }), false);
});

test('a session of another user does not make the token live', async () => {
  assert.equal(await isSessionLive(lookup([{ tokenHash: SID, userId: 'u2' }]).db, { userId: 'u1', sid: SID }), false);
});

test('a token with no session attached needs no lookup', async () => {
  const { db, calls } = lookup([]);
  assert.equal(await isSessionLive(db, { userId: 'u1' }), true);
  assert.equal(calls.length, 0);
});

test('a database error never lets a session-bound token in', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal(await isSessionLive(lookup([], true).db, { userId: 'u1', sid: SID }), false);
  } finally {
    console.error = original;
  }
});

test('revocation: nothing but a user closes everything; sid and exceptSid narrow it; both is refused', () => {
  assert.deepEqual(parseRevocation({ userId: 'u1' }), { userId: 'u1', scope: { kind: 'all' } });
  assert.deepEqual(parseRevocation({ userId: 'u1', sid: SID }), { userId: 'u1', scope: { kind: 'session', sid: SID } });
  assert.deepEqual(parseRevocation({ userId: 'u1', exceptSid: SID }), { userId: 'u1', scope: { kind: 'allExcept', sid: SID } });
  assert.equal(parseRevocation({ userId: 'u1', sid: SID, exceptSid: OTHER }), null);
});

test('revocation: a malformed body or session id is refused rather than widened to "all"', () => {
  for (const body of [null, 'x', {}, { userId: 5 }, { userId: '' }, { userId: 'u1', sid: 'nope' }, { userId: 'u1', sid: 5 }, { userId: 'u1', exceptSid: {} }, { userId: 'u1', sid: null }]) {
    assert.equal(parseRevocation(body), null);
  }
});

test('revocation: which connections close', () => {
  assert.equal(shouldClose({ kind: 'all' }, SID), true);
  assert.equal(shouldClose({ kind: 'all' }, undefined), true);
  assert.equal(shouldClose({ kind: 'session', sid: SID }, SID), true);
  assert.equal(shouldClose({ kind: 'session', sid: SID }, OTHER), false);
  assert.equal(shouldClose({ kind: 'session', sid: SID }, undefined), false);
  assert.equal(shouldClose({ kind: 'allExcept', sid: SID }, SID), false);
  assert.equal(shouldClose({ kind: 'allExcept', sid: SID }, OTHER), true);
  assert.equal(shouldClose({ kind: 'allExcept', sid: SID }, undefined), true);
});
