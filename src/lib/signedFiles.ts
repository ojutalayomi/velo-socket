/**
 * Chat files are private: the bucket does not allow public reads, so every link we hand out is
 * signed. Links are signed at read time and aligned to a window: everyone who asks inside the same
 * window gets the identical link for a file, so the browser and the media cache can reuse it.
 * A link stays valid for three windows from the start of the window it was signed in (24 to 36
 * hours), long enough for a message that waited in the offline queue.
 */
import { presignChatFileUrl } from '../s3.js';

export const CHAT_FILES_BUCKET = 'files-for-chat';
export const SIGN_WINDOW_MS = 12 * 60 * 60 * 1000;
export const LINK_LIFETIME_SECONDS = (3 * SIGN_WINDOW_MS) / 1000;

export function signingWindowStart(nowMs: number): Date {
  return new Date(Math.floor(nowMs / SIGN_WINDOW_MS) * SIGN_WINDOW_MS);
}

export type Presign = (bucket: string, key: string, signingDate: Date, expiresIn: number) => Promise<string>;

type FileLike = { key?: string; url?: string; [k: string]: unknown };

/** The storage key of an attachment; old rows may only have the public link. */
export function keyOfAttachment(att: FileLike): string | null {
  if (att.key) return String(att.key);
  if (!att.url) return null;
  try {
    return decodeURIComponent(new URL(att.url).pathname.slice(1)) || null;
  } catch {
    return null;
  }
}

export async function signChatFileUrl(key: string, nowMs: number = Date.now(), presign: Presign = presignChatFileUrl): Promise<string> {
  return presign(CHAT_FILES_BUCKET, key, signingWindowStart(nowMs), LINK_LIFETIME_SECONDS);
}

/** Copies of the attachments whose `url` is a signed link. A failed upload (empty url) stays empty. */
export async function signAttachments<T extends FileLike>(
  attachments: T[] | undefined,
  nowMs: number = Date.now(),
  presign: Presign = presignChatFileUrl
): Promise<T[]> {
  return Promise.all(
    (attachments ?? []).map(async (att) => {
      if (!att.url) return att;
      const key = keyOfAttachment(att);
      if (!key) return att;
      return { ...att, url: await signChatFileUrl(key, nowMs, presign) };
    })
  );
}
