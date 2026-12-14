import { ObjectId } from 'mongodb';
import type Redis from 'ioredis';

import { MongoDBClient } from '../mongodb.js';
import { io } from '../socket.js';
import type { MessageAttributes } from '../types.js';
import { ChatMessage } from './ChatMessage.js';
import { buildAiContext, buildGroupContext, type GroupFacts } from './aiContext.js';
import { nextAttempt, readReply } from './aiReply.js';
import { aiFallbackModel, aiModel, openRouter } from './openRouter.js';
import { withSenders } from './messageSender.js';
const CONTEXT_MESSAGES = 20;
/**
 * Room for the answer plus any hidden reasoning: reasoning models spend this budget thinking first,
 * and the DM bot already allows 5000. Override with AI_MAX_TOKENS.
 */
const MAX_REPLY_TOKENS = Number(process.env.AI_MAX_TOKENS) > 0 ? Number(process.env.AI_MAX_TOKENS) : 4000;
/** One request per user per chat in this window, so a group cannot run up the model bill. */
const COOLDOWN_SECONDS = 8;

const SYSTEM_PROMPT =
  'You are OyaGist AI, an assistant inside a group chat on OyaGist. Several people talk in this chat and ' +
  'each of their messages starts with their name. Answer the person who most recently mentioned ' +
  '@ai, using the earlier messages as context. Be concise, use Markdown only when it helps, and ' +
  'do not start your reply with your own name.';

const MAX_MEMBERS_FETCHED = 60;

async function loadGroupFacts(db: MongoDBClient, chatId: string, trigger: MessageAttributes): Promise<GroupFacts | null> {
  if (!ObjectId.isValid(chatId)) return null;
  const [chat, participants] = await Promise.all([
    db.chats().findOne({ _id: new ObjectId(chatId) }),
    db.chatParticipants().find({ chatId }).limit(MAX_MEMBERS_FETCHED + 1).toArray(),
  ]);
  if (!chat) return null;

  const total = participants.length > MAX_MEMBERS_FETCHED
    ? await db.chatParticipants().countDocuments({ chatId })
    : participants.length;
  const ids = [...new Set([...participants.map((p) => p.userId), ...(chat.adminIds ?? [])])]
    .filter((id) => ObjectId.isValid(id))
    .slice(0, MAX_MEMBERS_FETCHED + 20);
  const users = await db.users().find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray();
  const byId = new Map(users.map((u) => [u._id.toString(), u]));
  const label = (id: string) => byId.get(id)?.name || byId.get(id)?.username || 'Unknown';

  return {
    name: chat.name?.group ?? Object.values(chat.name ?? {})[0],
    description: chat.groupDescription,
    createdAt: chat.timestamp,
    isPrivate: chat.isPrivate,
    memberCount: total,
    admins: (chat.adminIds ?? []).map(label),
    members: participants.slice(0, MAX_MEMBERS_FETCHED).map((p) => {
      const u = byId.get(p.userId);
      return { name: label(p.userId), username: u?.username, bio: u?.bio };
    }),
    asker: { name: trigger.sender.name, username: trigger.sender.username },
  };
}

export interface GroupAiParams {
  db: MongoDBClient;
  redis: Redis;
  chatId: string;
  /** The saved message that mentioned @ai. */
  trigger: MessageAttributes;
  /** Persists and broadcasts the bot's reply (the bot is not a member of the group). */
  deliver: (reply: MessageAttributes, botId: string) => Promise<void>;
}

/** Replies to an `@ai` mention in a group, posting as the configured bot account. */
export async function replyAsAi(params: GroupAiParams): Promise<void> {
  const { db, redis, chatId, trigger, deliver } = params;
  const botId = process.env.AI_BOT_USER_ID;
  if (!botId || !ObjectId.isValid(botId)) {
    console.warn('[ai] AI_BOT_USER_ID is not set to a valid user id; ignoring @ai');
    return;
  }

  const askerId = trigger.sender.id;
  if (askerId === botId) return;

  const claimed = await redis.set(`ai:cooldown:${chatId}:${askerId}`, '1', 'EX', COOLDOWN_SECONDS, 'NX');
  if (!claimed) {
    io.to(`user:${askerId}`).emit('chatError', { error: 'OyaGist AI is still replying. Try again in a few seconds.' });
    return;
  }

  const bot = await db.users().findOne({ _id: new ObjectId(botId) });
  if (!bot) {
    console.error(`[ai] Bot user ${botId} not found`);
    return;
  }

  const room = `group:${chatId}`;
  const typingUser = { _id: botId, name: bot.name, username: bot.username, displayPicture: bot.displayPicture ?? '' };
  io.to(room).emit('userTyping', { user: typingUser, to: room, chatId });

  try {
    const history = await db
      .chatMessages()
      .find({ chatId })
      .sort({ timestamp: -1 })
      .limit(CONTEXT_MESSAGES)
      .toArray()
      // Messages store only the sender's id; the model needs names to tell people apart.
      .then((rows) => withSenders(db, rows));

    const facts = await loadGroupFacts(db, chatId, trigger).catch((error) => {
      console.error('[ai] Could not load group details:', error);
      return null;
    });
    const systemPrompt = facts ? `${SYSTEM_PROMPT}\n\n${buildGroupContext(facts)}` : SYSTEM_PROMPT;

    const messages = [
      { role: 'system' as const, content: systemPrompt },
      ...buildAiContext(history.reverse(), botId),
    ];

    // An empty answer is often transient, or a reasoning model that used up its token budget:
    // try once more (with more room if it ran out) before giving up.
    let result: unknown;
    let tokens = MAX_REPLY_TOKENS;
    let model = aiModel();
    for (let attempt = 1; ; attempt++) {
      result = await openRouter.chat.completions.create({
        model,
        messages,
        max_tokens: tokens,
      });
      const reading = readReply(result);
      if (reading.text) break;

      const usage = (result as { usage?: unknown })?.usage;
      console.warn(
        `[ai] Empty reply (attempt ${attempt}) model=${model} finish_reason=${reading.finishReason ?? 'none'} ` +
          `problem=${reading.problem ?? 'none'} max_tokens=${tokens} usage=${JSON.stringify(usage ?? null)}`
      );
      const next = nextAttempt(reading, tokens);
      if (attempt >= 2 || !next.retry) {
        throw new Error(`Empty AI response (${reading.problem ?? reading.finishReason ?? 'no text'})`);
      }
      tokens = next.tokens;
      // A second try on the same model that just failed is the weaker option when another is set.
      model = aiFallbackModel() ?? model;
    }

    const reply = await ChatMessage.fromOpenRouterResponse(result, chatId, askerId, botId, 'Markdown', 'Group');
    if (!reply) throw new Error('Empty AI response');

    // Group messages are addressed to the chat, and the reply threads under the question.
    reply.receiverId = chatId;
    reply.quotedMessageId = trigger._id ?? '';
    await deliver(reply.toMessageAttributes(), botId);
  } catch (error) {
    console.error('[ai] Failed to reply in group:', error);
    io.to(`user:${askerId}`).emit('chatError', { error: 'OyaGist AI could not reply right now.' });
  } finally {
    io.to(room).emit('userStopTyping', { user: typingUser, to: room, chatId });
  }
}
