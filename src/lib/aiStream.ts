/**
 * Pure helpers for streaming the AI bot's reply to the user's screen.
 *
 * The model produces text a few words at a time. Sending every word as its own socket event would be
 * wasteful, so `createStreamThrottle` passes on the text so far at most once per `intervalMs`.
 * Each event carries the WHOLE text so far (not just the new words), so a missed event costs nothing:
 * the next one repairs it.
 */

export type StreamThrottle = {
  /** The text so far. Emitted now, or dropped if one went out less than `intervalMs` ago. */
  push: (text: string) => void;
  /** The finished text. Always emitted, with `done` true. */
  finish: (text: string) => void;
};

export function createStreamThrottle(
  emit: (text: string, done: boolean) => void,
  intervalMs = 100,
  now: () => number = Date.now
): StreamThrottle {
  let lastEmit = -Infinity;
  return {
    push(text) {
      if (!text) return;
      const t = now();
      if (t - lastEmit < intervalMs) return;
      lastEmit = t;
      emit(text, false);
    },
    finish(text) {
      lastEmit = now();
      emit(text, true);
    },
  };
}

/** The words in one chunk of an OpenAI-style streamed reply ('' when the chunk carries none). */
export function chunkText(chunk: unknown): string {
  const content = (chunk as { choices?: { delta?: { content?: unknown } }[] })?.choices?.[0]?.delta?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : (part as { text?: string })?.text || '')).join('');
  }
  return '';
}
