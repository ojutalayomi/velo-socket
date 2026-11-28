import type { SocketTokenClaims } from './socketAuth.js';

/** The part of the database handle this needs, so it can be tested without one. */
export type TokensLookup = {
  collection(name: 'Tokens'): { findOne(filter: { tokenHash: string; userId: string }, options: { projection: { _id: 1 } }): Promise<unknown> };
};

/**
 * Is the web session this token was issued for still signed in? The web app deletes a session's
 * `Tokens` row when it ends (sign-out, removed device, password reset, suspension), and a socket
 * token on its own would keep working until it expires, so this is what makes revocation reach
 * new connections.
 *
 * A token with no session attached (the short ones the web app signs for its own calls) has
 * nothing to check and passes. A database error rejects: a connection is never let in unchecked.
 */
export async function isSessionLive(db: TokensLookup, claims: SocketTokenClaims): Promise<boolean> {
  if (!claims.sid) return true;
  try {
    const row = await db.collection('Tokens').findOne({ tokenHash: claims.sid, userId: claims.userId }, { projection: { _id: 1 } });
    return row != null;
  } catch (error) {
    console.error('Session check failed:', error);
    return false;
  }
}
