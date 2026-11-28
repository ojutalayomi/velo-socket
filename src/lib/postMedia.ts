import type { Db } from 'mongodb';

/**
 * Post media is a list of links to objects in our post bucket. The client supplies that list, so it
 * is checked on the way in, and the server only ever deletes an object it can prove belongs to the
 * person deleting the post.
 */

export const POST_MEDIA_BUCKET = 'post-s';
export const MAX_POST_MEDIA = 10;

const MAX_URL_LENGTH = 1024;
const POST_MEDIA_HOST = /^post-s\.s3([.-][a-z0-9-]+)*\.amazonaws\.com$/;

/** The object key a post-bucket link points at, or null if it is not one of ours. */
export function postMediaKey(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > MAX_URL_LENGTH) return null;
  // `new URL` quietly resolves `a/../b` to `b`, so the text we store would differ from the object we
  // act on. Refuse dot segments and encoded separators outright: one object, one spelling.
  if (/\\|%2e|%2f|%5c|(^|\/)\.{1,2}(\/|$)/i.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return null;
  if (!POST_MEDIA_HOST.test(url.hostname)) return null;

  let key: string;
  try {
    key = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  if (!key || /[\u0000-\u001f]/.test(key)) return null;
  if (key.split('/').some((part) => part === '' || part === '.' || part === '..')) return null;
  return key;
}

/**
 * A post's media list as sent by a client: absent means none; anything that is not a short list of
 * our own bucket's links is refused (null) so nothing arbitrary is ever stored under `Image`.
 */
export function sanitizePostMedia(input: unknown): string[] | null {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input) || input.length > MAX_POST_MEDIA) return null;
  const urls: string[] = [];
  for (const item of input) {
    if (postMediaKey(item) === null) return null;
    if (!urls.includes(item as string)) urls.push(item as string);
  }
  return urls;
}

/**
 * New uploads are keyed `YYYY/M/D/<uploaderId>/<name>` by the web app, so the owner is part of the
 * object's name and cannot be claimed by someone else's post. Older objects carry no owner and are
 * never deleted automatically.
 */
export function mediaKeyOwner(key: string): string | null {
  const parts = key.split('/');
  return parts.length >= 5 && /^[0-9a-f]{24}$/i.test(parts[3]) ? parts[3] : null;
}

/**
 * The keys that deleting `post` may remove: the post's own media, uploaded by `ownerId`, that no
 * other post, comment or quote still shows.
 */
export async function deletableMediaKeys(
  db: Db,
  post: Record<string, unknown>,
  ownerId: string
): Promise<string[]> {
  const postId = String(post.PostID ?? '');
  const links = Array.isArray(post.Image) ? post.Image : [];
  const keys: string[] = [];

  for (const link of links) {
    const key = postMediaKey(link);
    if (!key || mediaKeyOwner(key)?.toLowerCase() !== ownerId.toLowerCase() || keys.includes(key)) continue;

    let stillUsed = false;
    for (const collection of ['Posts', 'Posts_Comments', 'Posts_Shares']) {
      if (await db.collection(collection).findOne({ Image: link, PostID: { $ne: postId } }, { projection: { _id: 1 } })) {
        stillUsed = true;
        break;
      }
    }
    if (!stillUsed) keys.push(key);
  }
  return keys;
}
