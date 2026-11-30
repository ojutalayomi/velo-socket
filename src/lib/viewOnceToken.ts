import { randomBytes } from 'node:crypto';

/**
 * A view once file is never given out as a storage link. Opening it returns a token that this
 * server redeems exactly once: the first request gets the bytes, any later one (a copied link, a
 * second tab, a shared URL) gets nothing.
 */
export const VIEW_ONCE_TOKEN_TTL_SECONDS = 120;
const PREFIX = 'viewonce:token:';

type RedisLike = {
  set: (key: string, value: string, mode: 'EX', seconds: number) => Promise<unknown>;
  getdel: (key: string) => Promise<string | null>;
};

export type ViewOnceGrant = { key: string; type: string };

export function newToken(): string {
  return randomBytes(24).toString('base64url');
}

export async function issueViewOnceToken(redis: RedisLike, grant: ViewOnceGrant): Promise<string> {
  const token = newToken();
  await redis.set(PREFIX + token, JSON.stringify(grant), 'EX', VIEW_ONCE_TOKEN_TTL_SECONDS);
  return token;
}

/** Atomically takes the grant: only one caller ever gets it. */
export async function redeemViewOnceToken(redis: RedisLike, token: string): Promise<ViewOnceGrant | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const raw = await redis.getdel(PREFIX + token);
  if (!raw) return null;
  try {
    const grant = JSON.parse(raw) as ViewOnceGrant;
    return grant && typeof grant.key === 'string' ? grant : null;
  } catch {
    return null;
  }
}

/** Only media is served inline; anything else is sent as opaque bytes. */
export function servedContentType(type: string | undefined): string {
  return type && /^(image|video|audio)\/[a-z0-9.+-]+$/i.test(type) && !/svg/i.test(type) ? type : 'application/octet-stream';
}
