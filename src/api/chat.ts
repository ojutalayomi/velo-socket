import { Router } from 'express';
import type { RequestHandler } from 'express';
import { MessageAttributes, UserSchema } from '../types.js';
import { ChatMessage } from '../lib/ChatMessage.js';
import { chatSocketHandler } from '../lib/chatSocketHandler.js';
import { MongoDBClient } from '../mongodb.js';
import { io } from '../socket.js';
import { ObjectId } from 'mongodb';
import { SocialMediaUser } from '../lib/User.js';
import { aiModel, openRouter } from '../lib/openRouter.js';
import { requestUserId } from '../lib/serviceAuth.js';
import { chunkText, createStreamThrottle } from '../lib/aiStream.js';

const router = Router();

// The client sends the whole conversation; only the latest turns go to the model (cost, speed, request size).
const MAX_HISTORY_MESSAGES = 30;

const toOpenRouterMessage = (message: MessageAttributes, humanUserId: string) => {
  const role = message.sender.id === humanUserId ? 'user' : 'assistant';
  const firstAttachment = Array.isArray(message.attachments) && message.attachments.length > 0
    ? message.attachments[0]
    : null;

  if (!firstAttachment?.url || !firstAttachment.type?.startsWith('image/')) {
    return {
      role,
      content: message.content,
    };
  }

  return {
    role,
    content: [
      { type: 'text', text: message.content },
      { type: 'image_url', image_url: { url: firstAttachment.url } },
    ],
  };
};

const chatHandler: RequestHandler = async (req, res) => {
  const requestStart = Date.now();
  const botId = process.env.AI_BOT_USER_ID;
  let bot: SocialMediaUser | null = null;
  let streamId = '';
  let callerIdForStream = '';
  try {
    // Without this anyone could post into a bot chat as any user, and use the AI for free.
    if (!process.env.SOCKET_AUTH_SECRET) {
      res.status(503).json({ error: 'Chat endpoint not configured' });
      return;
    }
    const callerId = await requestUserId(req);
    if (!callerId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    callerIdForStream = callerId;
    const sent = req.body?.messages;
    if (!Array.isArray(sent) || sent.length === 0 || sent[sent.length - 1]?.sender?.id !== callerId) {
      res.status(403).json({ error: 'You can only send messages as yourself' });
      return;
    }

    if (!req.body.messages[req.body.messages.length - 1].receiverId) {
      console.error("Receiver ID is missing in the last message.");
      res.status(400).json({ error: "Receiver ID is missing in the last message." });
      return;
    }

    const db = await new MongoDBClient().init();
    const extractedReceiver = await db.users().findOne({ _id: new ObjectId(req.body.messages[req.body.messages.length - 1].receiverId) }) as UserSchema;
    bot = new SocialMediaUser(
      extractedReceiver
    );

    // The reply is posted as the receiver, so the receiver must really be a bot.
    if (bot.isUserNull() || bot._id.toString() !== botId) {
      console.error("Bot user not found.");
      res.status(400).json({ error: "Bot user not found." });
      return;
    }

    io.to(bot._id.toString()).emit('userTyping', { data: bot?.getClientSafeData(), to: bot?._id.toString() });
    const messages = (req.body.messages as MessageAttributes[]).slice(-MAX_HISTORY_MESSAGES);

    const lastUserMessage = messages[messages.length - 1];

    // The reply is streamed to the caller's screen while the model writes it. The message gets its
    // final id now so the half-written bubble on screen is the same message that is saved at the end.
    streamId = new ObjectId().toString();
    const messageId = streamId;
    const botUser = bot.getClientSafeData();
    const sender = {
      id: bot._id.toString(),
      name: botUser.name,
      displayPicture: botUser.displayPicture || '',
      username: botUser.username,
      verified: botUser.verified || false,
    };
    const timestamp = new Date().toISOString();
    let started = false;
    const throttle = createStreamThrottle((text, done) => {
      if (!started) {
        started = true;
        io.to(`user:${callerId}`).emit('userStopTyping', { data: bot?.getClientSafeData(), to: bot?._id.toString() });
      }
      io.to(`user:${callerId}`).emit('aiStream', {
        messageId,
        chatId: lastUserMessage.chatId,
        receiverId: lastUserMessage.sender.id,
        chatType: lastUserMessage.chatType,
        sender,
        timestamp,
        text,
        done,
      });
    });

    const modelStart = Date.now();
    let firstTokenMs = 0;
    const stream = await openRouter.chat.completions.create({
        model: aiModel(),
        messages: messages.map((message) => toOpenRouterMessage(message, lastUserMessage.sender.id)) as any,
        max_tokens: 5000,
        stream: true,
        stop: [
          'porn',
          'Pornography',
          'NSFW',
          'OnlyFans',
          'explicit'
        ],
    });

    let fullText = '';
    for await (const chunk of stream) {
      const piece = chunkText(chunk);
      if (!piece) continue;
      if (!firstTokenMs) firstTokenMs = Date.now() - modelStart;
      fullText += piece;
      throttle.push(fullText);
    }
    // Same shape the non-streaming call returned, so the rest of the flow is unchanged.
    const result = { choices: [{ message: { content: fullText } }] };

    console.log(`[AI] /api/chat model=${aiModel()} turns=${messages.length} first_token_ms=${firstTokenMs} model_ms=${Date.now() - modelStart} total_ms=${Date.now() - requestStart}`);

    const botResponse = await ChatMessage.fromOpenRouterResponse(
      result,
      lastUserMessage.chatId,
      lastUserMessage.sender.id,
      lastUserMessage.receiverId,
      "Markdown",
      lastUserMessage.chatType,
      messageId
    );

    if (fullText.trim()) throttle.finish(fullText.trim());

    if (!botResponse) {
      console.error("Failed to create bot response.");
      if (streamId) io.to(`user:${callerId}`).emit('aiStream', { messageId: streamId, failed: true });
      res.status(500).json({ error: "Failed to create bot response." });
      return;
    }

    io.to(lastUserMessage.receiverId).emit('userStopTyping', { data: bot?.getClientSafeData(), to: bot?._id.toString() });

    // Both are saved before the answer goes back, the user's message FIRST. Run together, the reply
    // (less to do) was saved before the message it answers, so the chat's "last message" and preview
    // ended up as the user's message. The bot's reply is then checked in the database, because it is
    // already on the user's screen (streamed) and a silent failure would hide here.
    await chatSocketHandler(lastUserMessage, db, callerId).catch(err => console.error("Error handling user message in chatSocketHandler:", err));
    await chatSocketHandler(botResponse.toMessageAttributes(), db).catch(err => console.error("Error handling bot response in chatSocketHandler:", err));
    const stored = await db.chatMessages().findOne({ _id: botResponse._id }, { projection: { _id: 1 } });
    if (!stored) console.error(`[AI] bot reply ${messageId} was NOT saved (chat ${lastUserMessage.chatId}, ${fullText.length} chars)`);
    else console.log(`[AI] bot reply ${messageId} saved`);
    res.json({ result: botResponse.toMessageAttributes(), reply: botResponse.content });
    return;
  } catch (error) {
    console.error('Error communicating with OpenRouter API:', error);
    // Tell the screen to drop the half-written reply.
    if (streamId && callerIdForStream) {
      io.to(`user:${callerIdForStream}`).emit('aiStream', { messageId: streamId, failed: true });
    }
    io.to(req.body.messages[req.body.messages.length - 1].receiverId).emit('userStopTyping', { data: bot?.getClientSafeData(), to: bot?._id.toString() || "" });
    res.status(500).json(
      { error: "Failed to get a response from the chatbot." },
    );
    return;
  }
}

router.post('/', chatHandler);

export default router;