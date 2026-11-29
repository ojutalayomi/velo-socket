import type { MongoDBClient } from '../mongodb.js';

const BATCH = 1000;

/**
 * What a deleted chat used to leave behind: the reactions to its messages, its invite links and
 * every member's settings for it. Run after the messages are gone (their ids are passed in).
 */
export async function purgeChatLeftovers(
  db: MongoDBClient,
  chatId: string,
  messageIds: string[]
): Promise<{ reactions: number; invites: number; settings: number }> {
  let reactions = 0;
  for (let i = 0; i < messageIds.length; i += BATCH) {
    reactions += (await db.chatReactions().deleteMany({ messageId: { $in: messageIds.slice(i, i + BATCH) } })).deletedCount;
  }
  const invites = (await db.chatInvites().deleteMany({ chatId })).deletedCount;
  const settings = (await db.chatSettings().deleteMany({ chatId })).deletedCount;
  return { reactions, invites, settings };
}
