import { timingSafeEqual } from 'crypto';

/**
 * Does an `Authorization: Bearer <secret>` header carry the shared server-to-server secret?
 * Constant-time, and false when either side is empty (an unset secret never matches).
 */
export function bearerMatches(header: string | undefined, secret: string | undefined): boolean {
  if (!secret) return false;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
