/**
 * Per-connection limits on how often a client may send events. A fixed window per event name,
 * with a catch-all for everything else, kept in memory (one limiter per socket, gone when it
 * disconnects). The sender of an abusive flood is told to slow down; nothing else is affected.
 */

export type LimitRule = { limit: number; windowMs: number };

export const DEFAULT_LIMIT: LimitRule = { limit: 300, windowMs: 10_000 };

/** Events that write, notify or cost something, so they get a much lower ceiling than chatter like typing. */
export const EVENT_LIMITS: Record<string, LimitRule> = {
  chatMessage: { limit: 40, windowMs: 60_000 },
  forwardMessages: { limit: 10, windowMs: 60_000 },
  addReaction: { limit: 60, windowMs: 60_000 },
  updateConversation: { limit: 60, windowMs: 60_000 },
  openViewOnce: { limit: 30, windowMs: 60_000 },
  post: { limit: 10, windowMs: 60_000 },
  'reactToPost': { limit: 60, windowMs: 60_000 },
  'reactToPost(share)': { limit: 20, windowMs: 60_000 },
  deletePost: { limit: 20, windowMs: 60_000 },
  follow: { limit: 30, windowMs: 60_000 },
  unfollow: { limit: 30, windowMs: 60_000 },
  'call:invite': { limit: 5, windowMs: 60_000 },
  'status:create': { limit: 20, windowMs: 60_000 },
  'status:delete': { limit: 20, windowMs: 60_000 },
  'status:like': { limit: 60, windowMs: 60_000 },
  'status:view': { limit: 120, windowMs: 60_000 },
  'chat:announce': { limit: 30, windowMs: 60_000 },
  'chat:updated': { limit: 30, windowMs: 60_000 },
  'chat:participantsAdded': { limit: 30, windowMs: 60_000 },
  'chat:participantsRemoved': { limit: 30, windowMs: 60_000 },
  'account:suspended': { limit: 10, windowMs: 60_000 },
  addChat: { limit: 20, windowMs: 60_000 },
};

export function createEventLimiter(
  rules: Record<string, LimitRule> = EVENT_LIMITS,
  fallback: LimitRule = DEFAULT_LIMIT
) {
  const windows = new Map<string, { start: number; count: number }>();
  return function allow(event: string, now = Date.now()): boolean {
    const rule = rules[event] ?? fallback;
    const key = event in rules ? event : '*';
    const w = windows.get(key);
    if (!w || now - w.start >= rule.windowMs) {
      windows.set(key, { start: now, count: 1 });
      return true;
    }
    w.count += 1;
    return w.count <= rule.limit;
  };
}
