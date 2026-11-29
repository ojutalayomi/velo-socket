import type { Document } from 'mongodb';

import { mediaKeyOwner, POST_MEDIA_BUCKET, postMediaKey } from './postMedia.js';

const FORWARD_PREFIX = 'status-forward/';

type Find = { find: (filter: Document, options?: Document) => { limit: (n: number) => { toArray: () => Promise<Document[]> } } };
type One = { findOne: (filter: Document, options?: Document) => Promise<Document | null> };
type Many = { deleteMany: (filter: Document) => Promise<{ deletedCount?: number }> };

export type StatusSweepDeps = {
  statuses: Find & One & Many;
  statusViewers: Many;
  statusLikes: Many;
  posts: One;
  postsComments: One;
  postsShares: One;
  /** Removes objects from the status bucket; throws if storage refuses any. */
  deleteObjects: (bucket: string, keys: string[]) => Promise<void>;
};

/**
 * The objects an expired status's author may have removed with it. The link is something the
 * author supplied, so a file goes only when it is provably theirs (uploaded under their id, or a
 * copy the server made for a forwarded message) and nothing else still shows it.
 */
async function removableKeys(deps: StatusSweepDeps, batch: Document[]): Promise<string[]> {
  const ids = batch.map((s) => s._id);
  const keys: string[] = [];
  for (const status of batch) {
    const link = status.mediaUrl;
    const key = postMediaKey(link);
    if (!key || keys.includes(key)) continue;
    const owner = typeof status.userId === 'string' ? status.userId.toLowerCase() : '';
    if (!(mediaKeyOwner(key)?.toLowerCase() === owner && owner) && !key.startsWith(FORWARD_PREFIX)) continue;

    if (await deps.statuses.findOne({ mediaUrl: link, _id: { $nin: ids } }, { projection: { _id: 1 } })) continue;
    let used = false;
    for (const posts of [deps.posts, deps.postsComments, deps.postsShares]) {
      if (await posts.findOne({ Image: link }, { projection: { _id: 1 } })) {
        used = true;
        break;
      }
    }
    if (!used) keys.push(key);
  }
  return keys;
}

/**
 * Removes statuses that have run out, with everything that hangs off them: their views and likes
 * and their media. The database's own expiry is only a late backstop (it would also strand the
 * files), so this is what normally ends a status.
 *
 * Storage goes first. If it fails the batch is left as it is and tried again on the next run,
 * rather than dropping the only record of which files to clear.
 *
 * @returns how many statuses were removed
 */
export async function sweepExpiredStatuses(deps: StatusSweepDeps, now = new Date(), batchSize = 200): Promise<number> {
  const nowIso = now.toISOString();
  let removed = 0;
  for (;;) {
    const batch = await deps.statuses
      .find({ expiresAt: { $lte: nowIso } }, { projection: { _id: 1, userId: 1, mediaUrl: 1 } })
      .limit(batchSize)
      .toArray();
    if (batch.length === 0) return removed;

    const keys = await removableKeys(deps, batch);
    if (keys.length) await deps.deleteObjects(POST_MEDIA_BUCKET, keys);

    const ids = batch.map((s) => s._id);
    const statusIds = ids.map(String);
    await deps.statusViewers.deleteMany({ statusId: { $in: statusIds } });
    await deps.statusLikes.deleteMany({ statusId: { $in: statusIds } });
    const result = await deps.statuses.deleteMany({ _id: { $in: ids } });
    removed += result.deletedCount ?? batch.length;
    if (batch.length < batchSize) return removed;
  }
}

/** Runs the sweep every 10 minutes, and once shortly after start so a backlog clears. */
export function startStatusSweep(run: () => Promise<unknown>) {
  const go = () => run().catch((error) => console.error('status sweep failed:', error));
  const timer = setInterval(go, 10 * 60_000);
  timer.unref?.();
  setTimeout(go, 20_000).unref?.();
  return timer;
}
