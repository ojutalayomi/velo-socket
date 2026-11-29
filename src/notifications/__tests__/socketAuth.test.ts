import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

import { verifySocketToken } from '../../lib/socketAuth.js';

const SECRET = 'test-secret';
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

function sign(claims: Record<string, unknown>, secret = SECRET, header: Record<string, unknown> = { alg: 'HS256', typ: 'JWT' }) {
  const body = `${b64(header)}.${b64(claims)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

const now = Date.now();
const valid = { sub: 'u1', aud: 'velo-socket', exp: Math.floor(now / 1000) + 600 };

test('a valid token gives its user id', () => {
  assert.equal(verifySocketToken(sign(valid), SECRET, now), 'u1');
});

test('rejects a token signed with another secret', () => {
  assert.equal(verifySocketToken(sign(valid, 'other'), SECRET, now), null);
});

test('rejects an altered payload', () => {
  const [h, , s] = sign(valid).split('.');
  assert.equal(verifySocketToken(`${h}.${b64({ ...valid, sub: 'someone-else' })}.${s}`, SECRET, now), null);
});

test('rejects expired tokens and the wrong audience', () => {
  assert.equal(verifySocketToken(sign({ ...valid, exp: Math.floor(now / 1000) - 1 }), SECRET, now), null);
  assert.equal(verifySocketToken(sign({ ...valid, aud: 'something-else' }), SECRET, now), null);
});

test('rejects other algorithms, including "none"', () => {
  assert.equal(verifySocketToken(`${b64({ alg: 'none' })}.${b64(valid)}.`, SECRET, now), null);
  assert.equal(verifySocketToken(sign(valid, SECRET, { alg: 'HS512' }), SECRET, now), null);
});

test('rejects missing, malformed and unconfigured input', () => {
  assert.equal(verifySocketToken(undefined, SECRET, now), null);
  assert.equal(verifySocketToken('not-a-token', SECRET, now), null);
  assert.equal(verifySocketToken(sign(valid), undefined, now), null);
});

import { socketTokenClaims } from '../../lib/socketAuth.js';

const SID = 'a'.repeat(64);

test('claims carry the session the token was issued for', () => {
  assert.deepEqual(socketTokenClaims(sign({ ...valid, sid: SID }), SECRET, now), { userId: 'u1', sid: SID });
  assert.deepEqual(socketTokenClaims(sign(valid), SECRET, now), { userId: 'u1' });
});

test('a session id that is not a SHA-256 hex string makes the token invalid', () => {
  for (const sid of ['short', 'A'.repeat(64), 5, null, {}, ['x']]) {
    assert.equal(socketTokenClaims(sign({ ...valid, sid }), SECRET, now), null);
  }
});

test('the session id cannot be added to a token without the secret', () => {
  const [h, , s] = sign(valid).split('.');
  assert.equal(socketTokenClaims(`${h}.${b64({ ...valid, sid: SID })}.${s}`, SECRET, now), null);
});

import { socketAuthConfigProblem, socketAuthEnforced } from '../../lib/socketAuth.js';

test('connections must carry a token unless that is switched off on purpose', () => {
  assert.equal(socketAuthEnforced({}), true);
  assert.equal(socketAuthEnforced({ SOCKET_AUTH_ENFORCE: 'true' }), true);
  assert.equal(socketAuthEnforced({ SOCKET_AUTH_ENFORCE: '' }), true);
  assert.equal(socketAuthEnforced({ SOCKET_AUTH_ENFORCE: 'FALSE' }), true);
  assert.equal(socketAuthEnforced({ SOCKET_AUTH_ENFORCE: 'no' }), true);
  assert.equal(socketAuthEnforced({ SOCKET_AUTH_ENFORCE: 'false' }), false);
});

test('in production the switch cannot turn enforcement off', () => {
  assert.equal(socketAuthEnforced({ NODE_ENV: 'production', SOCKET_AUTH_ENFORCE: 'false' }), true);
  assert.equal(socketAuthEnforced({ NODE_ENV: 'production' }), true);
});

test('the server will not start without the secret when enforcing', () => {
  assert.match(socketAuthConfigProblem({})!, /SOCKET_AUTH_SECRET/);
  assert.match(socketAuthConfigProblem({ NODE_ENV: 'production', SOCKET_AUTH_ENFORCE: 'false' })!, /SOCKET_AUTH_SECRET/);
  assert.match(socketAuthConfigProblem({ SOCKET_AUTH_SECRET: '' })!, /SOCKET_AUTH_SECRET/);
});

test('it starts with the secret, or with enforcement off outside production', () => {
  assert.equal(socketAuthConfigProblem({ SOCKET_AUTH_SECRET: 's' }), null);
  assert.equal(socketAuthConfigProblem({ NODE_ENV: 'production', SOCKET_AUTH_SECRET: 's' }), null);
  assert.equal(socketAuthConfigProblem({ SOCKET_AUTH_ENFORCE: 'false' }), null);
});

import { judgeHandshake } from '../../lib/socketAuth.js';

const on = { enforced: true, secret: SECRET, now };
const off = { enforced: false, secret: SECRET, now };

test('handshake: a user id with no token is refused when enforcing, which is the default', () => {
  assert.deepEqual(judgeHandshake('u1', undefined, on), { ok: false });
  assert.deepEqual(judgeHandshake('u1', '', on), { ok: false });
  assert.deepEqual(judgeHandshake('u1', undefined, { enforced: socketAuthEnforced({}), secret: SECRET }), { ok: false });
});

test('handshake: a token for that user is accepted, and its session is handed on', () => {
  assert.deepEqual(judgeHandshake('u1', sign({ ...valid, sid: SID }), on), { ok: true, claims: { userId: 'u1', sid: SID } });
});

test('handshake: a valid token for someone else cannot be used to connect as another user', () => {
  assert.deepEqual(judgeHandshake('victim', sign(valid), on), { ok: false });
  assert.deepEqual(judgeHandshake('victim', sign(valid), off), { ok: false });
});

test('handshake: bad, expired, forged or wrong-secret tokens are refused even with enforcement off', () => {
  const expired = sign({ ...valid, exp: Math.floor(now / 1000) - 1 });
  for (const proof of ['garbage', expired, sign(valid, 'other'), 5, {}]) {
    assert.deepEqual(judgeHandshake('u1', proof, off), { ok: false });
  }
});

test('handshake: no user id is refused outright', () => {
  for (const claimed of [undefined, '', null, 5, ['u1'], {}]) {
    assert.deepEqual(judgeHandshake(claimed, sign(valid), on), { ok: false });
    assert.deepEqual(judgeHandshake(claimed, undefined, off), { ok: false });
  }
});

test('handshake: with enforcement off (local development) a bare user id is let through', () => {
  assert.deepEqual(judgeHandshake('u1', undefined, off), { ok: true, claims: null });
});
