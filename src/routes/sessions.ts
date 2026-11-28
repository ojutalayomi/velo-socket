import { Router } from 'express';
import type { RequestHandler } from 'express';
import { ObjectId } from 'mongodb';
import { bearerMatches } from '../lib/internalAuth.js';
import { parseRevocation, shouldClose } from '../lib/revocationTarget.js';
import { io } from '../socket.js';

const router = Router();

/**
 * Called server-to-server by the web app after it ends a user's sessions (password reset, "sign out
 * everywhere"). The web app has already deleted the sessions, so nobody can open a new connection;
 * this closes the ones that are still open.
 * POST /api/sessions/revoked  { userId: string, sid?: string, exceptSid?: string }
 * With neither `sid` nor `exceptSid` every connection of the user closes; `sid` closes only that
 * session's connections, and `exceptSid` closes all but that session's.
 * Authorization: Bearer <SOCKET_BROADCAST_SECRET>
 */
const revokedHandler: RequestHandler = async (req, res) => {
  const secret = process.env.SOCKET_BROADCAST_SECRET;
  if (!secret) {
    // Fail closed, like the announcement broadcast.
    res.status(503).json({ error: 'Not configured' });
    return;
  }
  if (!bearerMatches(req.headers.authorization, secret)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const target = parseRevocation(req.body);
  if (!target || !ObjectId.isValid(target.userId)) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }

  try {
    const room = `user:${target.userId}`;
    if (target.scope.kind === 'all') {
      io.in(room).disconnectSockets(true);
      res.status(200).json({ ok: true });
      return;
    }
    let closed = 0;
    for (const connection of await io.in(room).fetchSockets()) {
      if (shouldClose(target.scope, connection.data?.sid)) {
        connection.disconnect(true);
        closed++;
      }
    }
    res.status(200).json({ ok: true, closed });
  } catch (error) {
    console.error('Could not close sockets after session revocation:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

router.post('/revoked', revokedHandler);

export default router;
