import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';

import { isSessionLive } from './sessionLive.js';
import { claimsFromBearer } from './socketAuth.js';

function bearer(header: string | undefined): string {
  return header?.startsWith('Bearer ') ? header.slice(7) : '';
}

/** Constant-time comparison of a presented secret with the configured one. */
export function secretMatches(presented: string, secret: string | undefined): boolean {
  if (!secret) return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A trusted server (the web app, an operator's tooling) presenting SOCKET_BROADCAST_SECRET. */
export const isServiceRequest = (req: Pick<Request, 'headers'>) =>
  secretMatches(bearer(req.headers.authorization), process.env.SOCKET_BROADCAST_SECRET);

/**
 * The signed-in user behind a request, from the token the web app issues, provided the session it
 * was issued for is still signed in.
 */
export async function requestUserId(
  req: Pick<Request, 'headers'>,
  // Loaded on first use: the database module connects as soon as it is imported.
  lookup: () => Promise<Parameters<typeof isSessionLive>[0]> = async () => (await import('../mongodb.js')).getMongoDb()
): Promise<string | null> {
  const claims = claimsFromBearer(req.headers.authorization);
  if (!claims) return null;
  return (await isSessionLive(await lookup(), claims)) ? claims.userId : null;
}
