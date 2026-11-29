import type { MongoDBClient } from '../mongodb.js';

/** Whether either of two people has blocked the other. */
export async function isBlockedEitherWay(db: MongoDBClient, a: string, b: string): Promise<boolean> {
  if (!a || !b || a === b) return false;
  const row = await db.blockedUsers().findOne(
    { $or: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
    { projection: { _id: 1 } }
  );
  return Boolean(row);
}

/**
 * The other person in a one-to-one chat, from the stored roster (never from the client's
 * `receiverId`). Null when it is not a two-person chat.
 */
export function otherMember(memberIds: string[], me: string): string | null {
  const others = Array.from(new Set(memberIds.filter((id) => id && id !== me)));
  return others.length === 1 ? others[0] : null;
}
