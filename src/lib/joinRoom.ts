/**
 * Rules for the legacy `join-room` event, which lets a connection join a plain named room (the
 * web app does not use it any more). Kept so old clients still work, but bounded: a name is short
 * and plain, and one connection can only hold a handful of such rooms.
 */

/** Private rooms: a user's own events, a chat's members, a call's participants. Never joinable by name. */
const RESERVED = /^(user|group|callu):/;
const NAME = /^[A-Za-z0-9_-]{1,64}$/;

export const MAX_LEGACY_ROOMS = 20;

export type JoinDecision =
  | { ok: true; room: string }
  | { ok: false; reason: 'not-a-string' | 'reserved' | 'bad-name' | 'too-many' };

/** `alreadyIn` is the rooms this connection has joined with this event so far. */
export function checkJoinRoom(room: unknown, alreadyIn: ReadonlySet<string>): JoinDecision {
  if (typeof room !== 'string') return { ok: false, reason: 'not-a-string' };
  if (RESERVED.test(room)) return { ok: false, reason: 'reserved' };
  if (!NAME.test(room)) return { ok: false, reason: 'bad-name' };
  // Joining a room again changes nothing, so it is allowed even at the limit.
  if (!alreadyIn.has(room) && alreadyIn.size >= MAX_LEGACY_ROOMS) return { ok: false, reason: 'too-many' };
  return { ok: true, room };
}

/** How many different people are in a room right now (two tabs of one person count once). */
export function distinctMembers(sockets: ReadonlyArray<{ data?: { userId?: unknown } }>): number {
  return new Set(sockets.map((s) => s.data?.userId).filter((id): id is string => typeof id === 'string' && id !== '')).size;
}
