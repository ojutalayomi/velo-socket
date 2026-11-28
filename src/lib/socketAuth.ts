import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Tokens are issued by the web app (GET /api/socket-token) after it has checked the user's
 * session: an HS256 JWT whose subject is the user id, signed with SOCKET_AUTH_SECRET.
 */
const AUDIENCE = 'velo-socket';

const decode = (part: string) => Buffer.from(part, 'base64url');

export type SocketTokenClaims = {
  userId: string;
  /**
   * The session this token was issued for (the SHA-256 of the session token, as stored in `Tokens`).
   * Tokens the web app signs for its own server-side calls are short-lived and have none.
   */
  sid?: string;
};

const SID_SHAPE = /^[a-f0-9]{64}$/;

/** What a valid, unexpired token says; null for anything else. */
export function socketTokenClaims(token: unknown, secret: string | undefined, now = Date.now()): SocketTokenClaims | null {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;

  try {
    if (JSON.parse(decode(header).toString()).alg !== 'HS256') return null;

    const expected = createHmac('sha256', secret).update(`${header}.${payload}`).digest();
    const given = decode(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

    const claims = JSON.parse(decode(payload).toString()) as { sub?: unknown; aud?: unknown; exp?: unknown; sid?: unknown };
    if (typeof claims.sub !== 'string' || !claims.sub) return null;
    if (claims.aud !== AUDIENCE) return null;
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return null;
    if (claims.sid !== undefined && (typeof claims.sid !== 'string' || !SID_SHAPE.test(claims.sid))) return null;
    return { userId: claims.sub, ...(claims.sid ? { sid: claims.sid } : {}) };
  } catch {
    return null;
  }
}

/** The user id a valid, unexpired token was issued for; null for anything else. */
export function verifySocketToken(token: unknown, secret: string | undefined, now = Date.now()): string | null {
  return socketTokenClaims(token, secret, now)?.userId ?? null;
}

/** Whether the socket server refuses connections that carry no token. Off until clients send one. */
export const socketAuthEnforced = () => process.env.SOCKET_AUTH_ENFORCE === 'true';

/** What an `Authorization: Bearer <token>` header proves, before the session is checked. */
export function claimsFromBearer(header: string | undefined): SocketTokenClaims | null {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  return socketTokenClaims(token, process.env.SOCKET_AUTH_SECRET);
}

/** The user id from an `Authorization: Bearer <token>` header. Signature and expiry only. */
export function userIdFromBearer(header: string | undefined): string | null {
  return claimsFromBearer(header)?.userId ?? null;
}
