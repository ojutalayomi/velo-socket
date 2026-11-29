/** Limits on what a chat message may carry. They match what the app's own composer allows. */

export const MAX_MESSAGE_CONTENT = 20_000;
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 50 * 1024 * 1024;

type IncomingAttachment = { name?: unknown; type?: unknown; data?: unknown; key?: unknown };

/** The size the file will have once stored (`data` is a byte array, or a Buffer's JSON form). */
function dataLength(data: unknown): number {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object' && Array.isArray((data as { data?: unknown }).data)) {
    return (data as { data: unknown[] }).data.length;
  }
  if (data && typeof (data as { byteLength?: unknown }).byteLength === 'number') {
    return (data as { byteLength: number }).byteLength;
  }
  return 0;
}

/** An error message for the sender, or null when the message is within limits. */
export function messageLimitError(content: unknown, attachments: unknown): string | null {
  if (content !== undefined && content !== null && (typeof content !== 'string' || content.length > MAX_MESSAGE_CONTENT)) {
    return 'That message is too long';
  }
  if (attachments === undefined || attachments === null) return null;
  if (!Array.isArray(attachments)) return 'Those attachments are not valid';
  if (attachments.length > MAX_ATTACHMENTS) return `You can send at most ${MAX_ATTACHMENTS} files at once`;
  let total = 0;
  for (const a of attachments as IncomingAttachment[]) {
    if (!a || typeof a !== 'object' || typeof a.name !== 'string' || a.name.length > 255 || typeof a.type !== 'string' || a.type.length > 127) {
      return 'Those attachments are not valid';
    }
    const size = dataLength(a.data);
    if (size > MAX_ATTACHMENT_BYTES) return 'One of the files is too large';
    total += size;
  }
  return total > MAX_TOTAL_ATTACHMENT_BYTES ? 'The files are too large together' : null;
}

/** A message cannot claim to be from the future; an old one (sent from an offline queue) keeps its time. */
export function clampTimestamp(value: unknown, now = Date.now()): string {
  const t = typeof value === 'string' || typeof value === 'number' ? new Date(value).getTime() : NaN;
  return new Date(Number.isFinite(t) ? Math.min(t, now) : now).toISOString();
}
