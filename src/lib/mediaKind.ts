/**
 * What kind of media a post leads with, stored on the post as `MediaKind` so explore can list
 * photos or videos from an index instead of testing every post's first link with a regex.
 *
 * "image" when the first link is a picture; anything else counts as "video", which is how the
 * explore "videos" tab has always treated non-picture media. A post with no media is stored as
 * "none": a post that carries no `MediaKind` at all was made before the field existed, and the web
 * app's backfill tags those. Keep IMAGE_URL_PATTERN in step with the web app's `lib/mediaType.ts`.
 */
export type MediaKind = 'image' | 'video';
/** What is stored: a post with no media says so, so "never tagged" can be told apart from "no media". */
export type StoredMediaKind = MediaKind | 'none';

const IMAGE_EXTENSIONS = 'png|jpe?g|gif|webp|bmp|svg|tiff?|avif';
const IMAGE_HOSTS =
  'images\\.unsplash\\.com|i\\.imgur\\.com|cdn\\.pixabay\\.com|lh[0-9]+\\.googleusercontent\\.com|pbs\\.twimg\\.com';

export const IMAGE_URL_PATTERN = `(^[^?#]*\\.(${IMAGE_EXTENSIONS})([-_]\\w+)?([?#].*)?$)|(^https?://(${IMAGE_HOSTS}))`;

const IMAGE_URL_RE = new RegExp(IMAGE_URL_PATTERN, 'i');

export function mediaKindOf(media: readonly unknown[] | null | undefined): MediaKind | undefined {
  const first = media?.[0];
  if (typeof first !== 'string' || first === '') return undefined;
  return IMAGE_URL_RE.test(first) ? 'image' : 'video';
}

/** The field to spread into a new post. Always present. */
export function mediaKindField(media: readonly unknown[] | null | undefined): { MediaKind: StoredMediaKind } {
  return { MediaKind: mediaKindOf(media) ?? 'none' };
}
