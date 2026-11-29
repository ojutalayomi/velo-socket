/** What a client may ask for over the socket, checked before anything is read or written. */

export const MAX_CAPTION_LENGTH = 5000;

/** A caption must be text of a sensible length. Anything else is refused, not trimmed into shape. */
export function sanitizeCaption(value: unknown): string | null {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > MAX_CAPTION_LENGTH) return null;
  return value;
}

/** Only these two are created over the socket (a repost or quote has its own event). */
export function createdPostType(value: unknown): 'post' | 'comment' | null {
  return value === 'post' || value === 'comment' ? value : null;
}

export type ReactionKind = 'like' | 'unlike' | 'bookmark' | 'unbookmark';

export type ReactionPlan = {
  /** Which collection holds the reaction. */
  collection: 'likes' | 'bookmarks';
  /** The counter on the post that moves. */
  key: 'NoOfLikes' | 'NoOfBookmarks';
  /** +1 when adding, -1 when taking back. */
  delta: 1 | -1;
  undo: boolean;
};

/**
 * What a reaction does, decided here from its type alone. The counter and the direction used to be
 * read from the client's message, which let it move any number on a post (comments, shares...).
 */
export function planReaction(type: unknown): ReactionPlan | null {
  switch (type) {
    case 'like':
      return { collection: 'likes', key: 'NoOfLikes', delta: 1, undo: false };
    case 'unlike':
      return { collection: 'likes', key: 'NoOfLikes', delta: -1, undo: true };
    case 'bookmark':
      return { collection: 'bookmarks', key: 'NoOfBookmarks', delta: 1, undo: false };
    case 'unbookmark':
      return { collection: 'bookmarks', key: 'NoOfBookmarks', delta: -1, undo: true };
    default:
      return null;
  }
}
