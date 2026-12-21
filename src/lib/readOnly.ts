/**
 * Read-only mode. An admin can put the whole site, or one account, into read-only: people can
 * still read, open chats and call-free things like typing and read receipts, but anything that
 * creates or changes content is refused. Mirrors `velo/src/lib/readOnly.ts` (keep in step).
 */
export const SITE_SETTINGS_ID = 'site';
export const DEFAULT_SITE_MESSAGE = 'OyaGist is in read-only mode right now. You can read, but not post or send.';
export const USER_READ_ONLY_MESSAGE = 'Your account is read-only. You can read, but not post or send.';

/** Socket events that create or change something. Everything else (typing, read receipts, joining rooms) still works. */
export const WRITE_EVENTS: ReadonlySet<string> = new Set([
  'chatMessage',
  'forwardMessages',
  'addReaction',
  'updateConversation',
  'updateSettings',
  'openViewOnce',
  'addChat',
  'chat:announce',
  'chat:updated',
  'post',
  'reactToPost',
  'reactToPost(share)',
  'deletePost',
  'follow',
  'unfollow',
  'followRequest',
  'followRequestAccepted',
  'followRequestRejected',
  'followRequestCancelled',
  'pinMessage',
  'unpinMessage',
  'status:create',
  'status:delete',
  'status:like',
  'call:invite',
]);

/** `admin`: admins are exempt from the site switch (so they can lift it), not from their own account switch. */
/**
 * Events that are deliberately allowed in read-only mode. Every event the server listens for must be
 * in exactly one of these two lists; `readOnlyCoverage.test.ts` fails when a new one is in neither.
 */
export const READ_ONLY_OK_EVENTS: ReadonlySet<string> = new Set([
  'register', 'activity', 'subscribeToUser', 'joinChat', 'leaveChat', 'join-room', 'user-joined', 'getRoomMembers',
  'typing', 'stopTyping', 'markRead', 'status:view',
  // Call signalling after an invite (the invite itself is a write).
  'call:answer', 'call:end', 'call:hangup', 'call:active', 'callOffer', 'offer', 'answer', 'candidate', 'hangup',
  'webrtc:offer', 'webrtc:answer', 'webrtc:candidate',
  // Relayed by the web server after its own (already gated) REST route.
  'chat:participantsAdded', 'chat:participantsRemoved', 'account:suspended',
]);

export type ReadOnlyState = { site: boolean; siteMessage?: string; user: boolean; admin?: boolean };

export function isWriteEvent(event: unknown): boolean {
  return typeof event === 'string' && WRITE_EVENTS.has(event);
}

/** The reason a write is refused, or null when it may go ahead. The site message wins over the account one; admins are not held by the site switch. */
export function readOnlyReason(state: ReadOnlyState): string | null {
  if (state.site && !state.admin) return state.siteMessage?.trim() || DEFAULT_SITE_MESSAGE;
  if (state.user) return USER_READ_ONLY_MESSAGE;
  return null;
}
