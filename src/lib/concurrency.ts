/** How many members one membership or roster announcement is delivered to at the same time. */
export const BROADCAST_CONCURRENCY = 10;

/**
 * Runs `run` for every item with at most `limit` running at once. Starts the next as soon as one
 * finishes. If one fails the rest still run to completion, then the first error is thrown.
 */
export async function forEachLimit<T>(
  items: readonly T[],
  limit: number,
  run: (item: T, index: number) => Promise<void>
): Promise<void> {
  let next = 0;
  let firstError: unknown;
  let failed = false;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        await run(items[index], index);
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  if (failed) throw firstError;
}
