/** Which of a user's live connections a "sessions ended" call asks to close. */
export type RevocationScope = { kind: 'all' } | { kind: 'session'; sid: string } | { kind: 'allExcept'; sid: string };

const SID_SHAPE = /^[a-f0-9]{64}$/;

/**
 * Reads the request body: nothing but `userId` closes every connection, `sid` closes only the
 * connections that belong to that one session, `exceptSid` closes all but that session's. Null when
 * the body is not usable (including asking for both, which has no sensible meaning).
 */
export function parseRevocation(body: unknown): { userId: string; scope: RevocationScope } | null {
  if (!body || typeof body !== 'object') return null;
  const { userId, sid, exceptSid } = body as Record<string, unknown>;
  if (typeof userId !== 'string' || !userId) return null;
  if (sid !== undefined && exceptSid !== undefined) return null;
  if (sid !== undefined) return typeof sid === 'string' && SID_SHAPE.test(sid) ? { userId, scope: { kind: 'session', sid } } : null;
  if (exceptSid !== undefined) return typeof exceptSid === 'string' && SID_SHAPE.test(exceptSid) ? { userId, scope: { kind: 'allExcept', sid: exceptSid } } : null;
  return { userId, scope: { kind: 'all' } };
}

/** Whether a connection (remembering the session it signed in with, if any) is one to close. */
export function shouldClose(scope: RevocationScope, connectionSid: unknown): boolean {
  switch (scope.kind) {
    case 'all':
      return true;
    case 'session':
      return connectionSid === scope.sid;
    case 'allExcept':
      // A connection with no session attached cannot be shown to be the one that stays.
      return connectionSid !== scope.sid;
  }
}
