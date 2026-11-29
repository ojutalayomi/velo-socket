/** A call is one-to-one (a DM) or a group call; no other kind of chat can host one. */
export function callKind(storedChatType: unknown): 'DM' | 'Group' | null {
  return storedChatType === 'DM' ? 'DM' : storedChatType === 'Group' ? 'Group' : null;
}
