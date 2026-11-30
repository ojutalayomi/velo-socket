/**
 * Remembers who is in which chat, so the socket events that only need a yes (typing, reactions,
 * read marks, pins, call joins...) stop costing one database read each.
 *
 * Only "yes" is kept, and only briefly:
 *  - a "no" is never cached, so someone who has just been added is let in at once;
 *  - a "yes" expires after `ttlMs`, and is dropped the moment this server hears of a removal
 *    (`forget`, `forgetChat`). Membership is also changed by the web app, which tells this server
 *    on a best-effort basis, so the short expiry is the backstop if that message is lost.
 *
 * Anything that decides who receives a message or what a member may do to the chat itself still
 * reads the live member list.
 */
export const MEMBERSHIP_TTL_MS = 20_000;
export const MEMBERSHIP_MAX_CHATS = 20_000;

export interface MembershipCache {
  /** True when the user is (still) known to be in the chat; false means "unknown", not "no". */
  has(chatId: string, userId: string): boolean;
  remember(chatId: string, userId: string): void;
  forget(chatId: string, userId: string): void;
  forgetChat(chatId: string): void;
  size(): number;
}

export function createMembershipCache(
  opts: { ttlMs?: number; maxChats?: number; clock?: () => number } = {}
): MembershipCache {
  const ttlMs = opts.ttlMs ?? MEMBERSHIP_TTL_MS;
  const maxChats = opts.maxChats ?? MEMBERSHIP_MAX_CHATS;
  const clock = opts.clock ?? Date.now;
  const chats = new Map<string, Map<string, number>>();

  return {
    has(chatId, userId) {
      const members = chats.get(chatId);
      const until = members?.get(userId);
      if (until === undefined) return false;
      if (clock() >= until) {
        members!.delete(userId);
        if (members!.size === 0) chats.delete(chatId);
        return false;
      }
      return true;
    },
    remember(chatId, userId) {
      let members = chats.get(chatId);
      if (!members) {
        members = new Map();
        chats.set(chatId, members);
        while (chats.size > maxChats) {
          const oldest = chats.keys().next().value;
          if (oldest === undefined || oldest === chatId) break;
          chats.delete(oldest);
        }
      }
      members.set(userId, clock() + ttlMs);
    },
    forget(chatId, userId) {
      const members = chats.get(chatId);
      if (!members) return;
      members.delete(userId);
      if (members.size === 0) chats.delete(chatId);
    },
    forgetChat(chatId) {
      chats.delete(chatId);
    },
    size() {
      let total = 0;
      for (const members of chats.values()) total += members.size;
      return total;
    },
  };
}

/**
 * Answers from the cache when it can, otherwise asks `lookup` once (callers that ask at the same
 * moment share that one lookup) and remembers a "yes".
 */
export function createMembershipCheck(
  cache: MembershipCache,
  lookup: (chatId: string, userId: string) => Promise<boolean>
) {
  const inFlight = new Map<string, Promise<boolean>>();
  return async (chatId: string, userId: string): Promise<boolean> => {
    if (!chatId || !userId) return false;
    if (cache.has(chatId, userId)) return true;
    const key = `${chatId}\u0000${userId}`;
    const pending = inFlight.get(key);
    if (pending) return pending;
    const started = lookup(chatId, userId)
      .then((isMember) => {
        if (isMember) cache.remember(chatId, userId);
        return isMember;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, started);
    return started;
  };
}
