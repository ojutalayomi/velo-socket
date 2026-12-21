import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';

import { createBoundedCache } from './boundedCache.js';
import { SITE_SETTINGS_ID, type ReadOnlyState } from './readOnly.js';

// Short, so an admin's switch reaches this server within seconds without a read per event.
const TTL_MS = 10_000;
const siteCache = createBoundedCache<{ on: boolean; message?: string }>({ ttlMs: TTL_MS, maxEntries: 1 });
const userCache = createBoundedCache<{ readOnly: boolean; admin: boolean }>({ ttlMs: TTL_MS, maxEntries: 5000 });

async function readSite(db: Db) {
  const hit = siteCache.get('site');
  if (hit) return hit;
  const doc = await db.collection('Site_Settings').findOne({ _id: SITE_SETTINGS_ID as never });
  const value = { on: doc?.readOnly === true, message: typeof doc?.readOnlyMessage === 'string' ? doc.readOnlyMessage : undefined };
  siteCache.set('site', value);
  return value;
}

async function readUser(db: Db, userId: string) {
  const hit = userCache.get(userId);
  if (hit !== undefined) return hit;
  const user = ObjectId.isValid(userId)
    ? await db.collection('Users').findOne({ _id: new ObjectId(userId) }, { projection: { readOnly: 1, role: 1 } })
    : null;
  const value = { readOnly: user?.readOnly === true, admin: user?.role === 'admin' };
  userCache.set(userId, value);
  return value;
}

/** Whether writes are refused right now. If the database cannot be reached the answer is "no": an outage must not silence everyone. */
export async function getReadOnlyState(db: Db, userId: string | undefined): Promise<ReadOnlyState> {
  try {
    const [site, user] = await Promise.all([readSite(db), userId ? readUser(db, userId) : { readOnly: false, admin: false }]);
    return { site: site.on, siteMessage: site.message, user: user.readOnly, admin: user.admin };
  } catch (error) {
    console.error('read-only check failed:', error);
    return { site: false, user: false };
  }
}
