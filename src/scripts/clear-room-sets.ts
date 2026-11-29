/**
 * Deletes the `room:<id>` Redis sets that the old `join-room` handler left behind. Nothing reads
 * them any more (who is in a room is now socket.io's live membership), and they had no expiry.
 *
 *   npm run cleanup:room-sets            # dry run, changes nothing
 *   npm run cleanup:room-sets -- --apply # deletes them
 *
 * Deploy the new server first, so nothing is writing them while this runs. Safe to run again.
 */
import { redis } from '../redis.js';

async function clearRoomSets() {
  const apply = process.argv.includes('--apply');
  let found = 0;
  let deleted = 0;

  // SCAN, never KEYS: it does not block Redis while it walks the keyspace.
  const stream = redis.scanStream({ match: 'room:*', count: 500 });
  for await (const keys of stream as AsyncIterable<string[]>) {
    found += keys.length;
    if (apply && keys.length > 0) deleted += await redis.unlink(...keys);
  }

  console.log(`${found} room:* keys found.`);
  console.log(apply ? `Deleted ${deleted}.` : 'Dry run: nothing deleted. Run again with --apply.');
}

clearRoomSets()
  .then(() => redis.quit())
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
