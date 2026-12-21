import { startViewOnceSweep } from './lib/viewOnce.js';
import { config } from 'dotenv';
config()
import cors from "cors";
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { join } from 'path';
import { getPrivacy, invalidatePrivacy, filterVisibleOnline } from './privacy.js';
import { updateUserOnlineStatus, updateLastActive, fetchUserGroup, updateReadReceipts, HEARTBEAT_INTERVAL } from './utils.js';
import { heartbeat, getOnlineUserIds, isUserOnline, markConnected, markDisconnected, startPresenceSweep } from './presence.js';
import './socket/chats.js'
import './socket/blog.js'
import './socket/follow.js'
import './socket/calls.js'
import './socket/status.js'
import { io, UserSocket } from './socket.js';
import { app, corsOptions, server } from './server.js';
import callsRouter from './routes/calls.js';
import announcementsRouter from './routes/announcements.js';
import sessionsRouter from './routes/sessions.js';
import viewOnceRouter from './routes/viewOnce.js';
import { createEventLimiter } from './lib/eventLimiter.js';
import { checkJoinRoom, distinctMembers } from './lib/joinRoom.js';
import { socketAuthConfigProblem } from './lib/socketAuth.js';
import { offlineMessageManager } from './offline-messages.js';
import { redis as sharedRedis } from './redis.js';
import chatHandler from './api/chat.js';
import { MongoDBClient, getMongoDb } from './mongodb.js';
import { ensureInAppIndexes } from './notifications/inApp.js';
import { isWriteEvent, readOnlyReason } from './lib/readOnly.js';
import { getReadOnlyState } from './lib/readOnlyState.js';
import { startScheduledPostSweep, sweepScheduledPosts } from './lib/scheduledPosts.js';
import { startStatusSweep, sweepExpiredStatuses } from './lib/statusSweep.js';
import { deleteFileFromS3 } from './s3.js';
import { withAuthors } from './lib/postAuthors.js';
import { publishPost } from './socket/blog.js';
import type { BlogPost } from './types.js';

// Refuse to start misconfigured: without the auth secret every user id is just a claim anyone can make.
const authProblem = socketAuthConfigProblem();
if (authProblem) {
  console.error(`Refusing to start: ${authProblem}`);
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && process.env.SOCKET_AUTH_ENFORCE === 'false') {
  console.warn('SOCKET_AUTH_ENFORCE=false is ignored in production: connections must carry a signed token.');
}

app.use(cors(corsOptions));

// API routes
app.use('/api/calls', callsRouter);
app.use('/api/announcements', announcementsRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/view-once', viewOnceRouter);
app.use('/api/chat', chatHandler)

let port = Number(process.env.PORT) || 8080;
console.log('Port:', port);

export const redis = sharedRedis;

startPresenceSweep(sharedRedis);
startViewOnceSweep(() => new MongoDBClient().init());

// Posts scheduled for later go live here, on the server that already owns the announcing.
startScheduledPostSweep(async () => {
  const db = await new MongoDBClient().init();
  // While the site is read-only nothing new goes live; due posts wait and go out once it is lifted.
  if ((await getReadOnlyState(await getMongoDb(), undefined)).site) return 0;
  // Posts by read-only accounts wait too; they go out once the account is allowed to post again.
  const held = (await db.users().find({ readOnly: true }, { projection: { _id: 1 } }).toArray()).map((u) => String(u._id));
  return sweepScheduledPosts(db.posts() as never, async (doc) => {
    const [withAuthor] = await withAuthors(db.users(), [doc]);
    await publishPost(withAuthor as unknown as BlogPost);
  }, new Date(), 50, held);
});

// Expired statuses are removed here, with their views, likes and media, before the database's own backstop.
startStatusSweep(async () => {
  const db = await new MongoDBClient().init();
  return sweepExpiredStatuses({
    statuses: db.statuses() as never,
    statusViewers: db.statusViewers() as never,
    statusLikes: db.statusLikes() as never,
    posts: db.posts() as never,
    postsComments: db.postsComments() as never,
    postsShares: db.postsShares() as never,
    deleteObjects: deleteFileFromS3,
  });
});

async function ensureNotificationIndexes() {
  try {
    const db = await new MongoDBClient().init();
    await Promise.all([
      db.blockedUsers().createIndex({ blockerId: 1, blockedId: 1 }, { unique: true }),
      db.blockedUsers().createIndex({ blockedId: 1 }),
      db.userSettings().createIndex({ userId: 1 }, { unique: true }),
      // Only unpublished posts are indexed, so these stay tiny.
      db.posts().createIndex({ scheduledFor: 1 }, { partialFilterExpression: { scheduledFor: { $exists: true } } }),
      db.posts().createIndex({ UserId: 1, scheduledFor: 1 }, { partialFilterExpression: { scheduledFor: { $exists: true } } }),
    ]);
    await ensureInAppIndexes(db);
  } catch (error) {
    console.error('Failed to create notification indexes:', error);
  }
}

ensureNotificationIndexes();

// offlineMessageManager is initialized in offline-messages.ts using shared redis

// Socket connection handling
io.on('connection', async (socket: UserSocket) => {
  // console.log('Connected to the socket ctrl');
  const userId = socket.handshake.query.userId as string;
  // Read by other connections' room-membership checks (a RemoteSocket only has `data`).
  socket.data.userId = userId;

  // A client that floods events is refused for the rest of the window; everyone else is unaffected.
  // (This replaces a per-connection timer that was never cleared and never had anything to send.)
  const allowEvent = createEventLimiter();
  socket.use(([event], next) => {
    if (typeof event !== 'string' || allowEvent(event)) return next();
    next(new Error('Too many requests. Slow down.'));
  });

  // Read-only mode (whole site or this account): refuse anything that creates or changes content.
  socket.use(async ([event], next) => {
    if (!isWriteEvent(event)) return next();
    const db = await getMongoDb();
    const reason = readOnlyReason(await getReadOnlyState(db, userId));
    if (!reason) return next();
    socket.emit('readOnly', { event, message: reason });
    next(new Error(reason));
  });

  socket.on('register', async () => {
    // console.log('Connected to the socket ctrl:', userId);
    if (userId) {
      const groups: string[] = (await fetchUserGroup(userId)).map(group =>`group:${group._id.toString()}`);
      // Join personal and group rooms BEFORE emitting pending messages
      socket.join(`user:${userId}`);
      socket.join(groups);

      // Always attempt to deliver any pending offline messages after joining rooms
      await offlineMessageManager.handleUserOnline(userId);

      // Send the current presence snapshot so clients that were disconnected
      // do not keep stale online/offline state from missed status events.
      socket.emit('onlineUsers', await filterVisibleOnline(await getOnlineUserIds(redis)));
    }
  });

  if (userId) {
    await markConnected(redis, userId);
    await updateUserOnlineStatus(userId, true, redis);
  }

  socket.on('updateSettings', async (data: {
    twoFactorAuth: boolean;
    loginAlerts: boolean;
    showOnlineStatus: boolean;
    showLastSeen: boolean;
    showReadReceipts: boolean;
    showTypingStatus: boolean;
  }) => {
    // The saved settings are the source of truth (the web API stores them before emitting
    // this), so drop the cached copy and tell everyone the current online status.
    if (userId) {
      invalidatePrivacy(userId);
      const visible = (await getPrivacy(userId)).showOnlineStatus;
      const online = await isUserOnline(redis, userId);
      io.emit('userStatus', { userId, status: online && visible ? 'online' : 'offline' });
    }
    if (data.showLastSeen) {
      await updateLastActive(userId as string, redis);
    }
    if (data.showReadReceipts) {
      await updateReadReceipts(userId as string, redis);
    }
  });

  socket.on('activity', () => {
    updateLastActive(userId as string, redis);
  });

  const heartbeatTimer = setInterval(() => {
    if (userId) {
      heartbeat(redis, userId).catch((error) => console.error('Heartbeat failed:', error));
    }
  }, HEARTBEAT_INTERVAL);

  socket.on('disconnecting', () => {
    import('./socket/calls.js')
      .then(({ handleCallSocketDisconnecting }) => handleCallSocketDisconnecting(socket))
      .catch((error) => console.error('Error ending calls on disconnect:', error));
  });

  socket.on('disconnect', async () => {
    clearInterval(heartbeatTimer);
    if (userId) {
      await markDisconnected(redis, userId);
      if (!(await isUserOnline(redis, userId))) {
        await updateUserOnlineStatus(userId, false, redis);
      }
    }
    socket.removeAllListeners();
  });

  // Legacy events kept for compatibility. None of them may reach a room the sender has not
  // joined: `group:` rooms are only joined after a membership check (joinChat).
  const inGroupRoom = (room: unknown): room is string =>
    typeof room === 'string' && socket.rooms.has(`group:${room}`);

  socket.on('offer', (data) => {
    const { room, offer } = data ?? {};
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('offer', {offer, room});
  });

  socket.on('callOffer', (data) => {
    const { room, offer } = data ?? {};
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('offer', {offer, room});
  });

  const legacyRooms = new Set<string>();
  socket.on('join-room', async (roomId) => {
    // These prefixes are private rooms (a user's own events, a chat's members, a call's
    // participants). Joining one by name would let anyone listen in on it; the name and the number
    // of rooms are bounded too (see lib/joinRoom.ts).
    const decision = checkJoinRoom(roomId, legacyRooms);
    if (!decision.ok) {
      console.warn(`join-room rejected (${decision.reason}) for user ${userId}`);
      return;
    }

    await socket.join(decision.room);
    legacyRooms.add(decision.room);

    // Who is in the room is socket.io's own live membership, which goes away when people leave or
    // disconnect. (It used to be a Redis set per room that nothing ever cleaned up.)
    if (!decision.room.startsWith('call_')) {
      const members = await io.in(decision.room).fetchSockets();
      if (distinctMembers(members) >= 2) {
        io.to(decision.room).emit('user-joined');
      }
    }
  });

  socket.on('hangup', (room) => {
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('remote-hangup', room)
  })

  socket.on('user-joined', (payload) => {
    const room = typeof payload === 'string' ? payload : (payload && payload.room);
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('user-joined', room)
  })

  socket.on('answer', (data) => {
    const { room, answer } = data ?? {};
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('answer', answer);
  });

  socket.on('candidate', (data) => {
    const { room, candidate } = data ?? {};
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('candidate', candidate);
  });

  // New: call hangup broadcast
  socket.on('call:hangup', (data: { room: string }) => {
    const { room } = data || ({} as any);
    if (!inGroupRoom(room)) return;
    io.to(`group:${room}`).emit('call:hangup', { room });
  });

  // Call invitation handling (new API)
  socket.on('call:invite', async (data: {
    roomId: string;
    targetUserId?: string;
    callType: 'audio' | 'video';
    chatType: 'DM' | 'Group';
  }) => {
    const { handleCallInvite } = await import('./socket/calls.js');
    await handleCallInvite(socket, data);
  });

  // Call answer handling
  socket.on('call:answer', async (data: {
    callId: string;
    accepted: boolean;
  }) => {
    const { handleCallAnswer } = await import('./socket/calls.js');
    await handleCallAnswer(socket, data);
  });

  // Call end handling
  socket.on('call:end', async (data: {
    callId: string;
  }) => {
    const { handleCallEnd } = await import('./socket/calls.js');
    await handleCallEnd(socket, data);
  });

  // WebRTC signaling for calls
  socket.on('call:active', async (data: { roomId?: string }) => {
    const { handleCallActive } = await import('./socket/calls.js');
    await handleCallActive(socket, data);
  });

  socket.on('webrtc:offer', async (data: {
    callId: string;
    to: string;
    offer: any;
  }) => {
    const { handleWebRTCOffer } = await import('./socket/calls.js');
    handleWebRTCOffer(socket, data);
  });

  socket.on('webrtc:answer', async (data: {
    callId: string;
    to: string;
    answer: any;
  }) => {
    const { handleWebRTCAnswer } = await import('./socket/calls.js');
    handleWebRTCAnswer(socket, data);
  });

  socket.on('webrtc:candidate', async (data: {
    callId: string;
    to: string;
    candidate: any;
  }) => {
    const { handleWebRTCCandidate } = await import('./socket/calls.js');
    handleWebRTCCandidate(socket, data);
  });

  socket.on('error', (error) => {
    console.error('Socket error:', error);
  });

  // `user:<id>` is that user's private channel (messages, notifications, call invites), so a
  // connection may only ever be in its own. Asking about someone else just gets their status.
  socket.on('subscribeToUser', async (subjectId: string) => {
    if (typeof subjectId !== 'string' || !subjectId) return;
    if (subjectId === userId) socket.join(`user:${userId}`);
    const isOnline = await isUserOnline(redis, subjectId);
    const visible = (await getPrivacy(subjectId)).showOnlineStatus;
    socket.emit('userStatus', { userId: subjectId, status: isOnline && visible ? 'online' : 'offline' });
  });

  // Answers only the asker, and only about a room it is in.
  socket.on('getRoomMembers', (chatId: string) => {
    if (typeof chatId !== 'string' || !socket.rooms.has(chatId)) return;
    const room = io.sockets.adapter.rooms.get(chatId);
    socket.emit('roomMembers', { chatId, members: room ? Array.from(room) : [] });
  });
});

// Handle connection errors
io.engine.on("connection_error", (err) => {
  // console.error('Connection error:', err);
  console.log('Error details:', JSON.stringify(err, null, 2)); // Log detailed error
});

// Basic routes
app.get("/", (_, res) => {
  console.log('Hi');
  res.status(200).json("Hello World!");
});

app.get("/socket", (_, res) => {
  res.status(202).json({ message: 'Success' });
});

app.get("/health", (_, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Error handling middleware
app.use((err: any, req: any, res: any, next: any) => {
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'CORS: origin not allowed' });
  }
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});


app.all("*", (_, res) => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  res.status(404).sendFile(join(__dirname.replace('src', 'public'), '/404.html'));
})

// Start the server
server.listen(port, () => {
  console.log(`Listening on port ${port}...`);
}).on('error', async (error) => {
  console.error('Server error ->', error.message);
});

// A Redis outage rejects in-flight commands (MaxRetriesPerRequestError). Those come from async
// socket handlers with no catch, and Node 22 would kill the whole server on them.
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? `${reason.name}: ${reason.message}` : reason);
});

process.on('SIGINT', () => {
  console.log('\nSIGINT received. Closing HTTP server...');
  server.close(() => {
    console.log('HTTP server closed. Exiting.');
    process.exit(0);
  });

  // Force close after 10s if stuck
  setTimeout(() => process.exit(1), 10000);
});
