import { ObjectId } from 'mongodb';
import type { MongoDBClient } from '../mongodb.js';

/*
 * Private accounts (Users.isPrivate): their posts, replies and shares reach only the people who
 * follow them, and they follow back nobody automatically. Following one is a request the owner
 * approves (Follow_Requests); the web app owns that flow. This is the same rule as
 * `src/lib/privateAccounts.ts` in the web app: keep them in step.
 */

const ACTIVE = { $or: [{ follow: { $exists: false } }, { follow: true as const }] };

/**
 * Who may see what this author posts, when the account is private: the author and every follower.
 * null means the account is not private (or unknown), so its own audience rules are all there is.
 */
export async function getPrivateAudience(db: MongoDBClient, authorId: string): Promise<string[] | null> {
  if (!ObjectId.isValid(authorId)) return null;
  const author = await db.users().findOne({ _id: new ObjectId(authorId) }, { projection: { isPrivate: 1 } });
  if (!author?.isPrivate) return null;
  const followers = await db
    .followers()
    .find({ followedId: authorId, ...ACTIVE }, { projection: { followerId: 1 } })
    .toArray();
  return [authorId, ...followers.map((row) => row.followerId)];
}

/** Narrows who is told about something this author did: followers only when the account is private. */
export async function limitToFollowers(
  db: MongoDBClient,
  authorId: string,
  audience: string[] | null
): Promise<string[] | null> {
  const allowed = await getPrivateAudience(db, authorId);
  if (!allowed) return audience;
  if (!audience) return allowed;
  const set = new Set(allowed);
  return audience.filter((id) => set.has(id));
}
