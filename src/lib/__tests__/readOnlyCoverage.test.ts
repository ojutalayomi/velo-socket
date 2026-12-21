import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { READ_ONLY_OK_EVENTS, WRITE_EVENTS } from '../readOnly.js';

const src = join(process.cwd(), 'src');
const files = ['app.ts', ...readdirSync(join(src, 'socket')).filter((f) => f.endsWith('.ts')).map((f) => join('socket', f))];
const LIFECYCLE = new Set(['connection', 'disconnect', 'disconnecting', 'error']);

test('every socket event is classified as a write or as allowed in read-only mode', () => {
  const found = new Set<string>();
  for (const f of files) {
    for (const m of readFileSync(join(src, f), 'utf8').matchAll(/\bsocket\.on\(\s*['"]([^'"]+)['"]/g)) found.add(m[1]);
  }
  assert.ok(found.size > 20, 'the scan should find the handlers');
  const unclassified = [...found].filter((e) => !LIFECYCLE.has(e) && !WRITE_EVENTS.has(e) && !READ_ONLY_OK_EVENTS.has(e));
  assert.deepEqual(unclassified, [], 'add each to WRITE_EVENTS or READ_ONLY_OK_EVENTS in lib/readOnly.ts');
});

test('no event is in both lists', () => {
  assert.deepEqual([...WRITE_EVENTS].filter((e) => READ_ONLY_OK_EVENTS.has(e)), []);
});

test('handlers registered with a variable name are only the pin pair, which are writes', () => {
  let dynamic = 0;
  for (const f of files) {
    for (const m of readFileSync(join(src, f), 'utf8').matchAll(/\bsocket\.on\(\s*([^'"\s][^,)]*)/g)) dynamic++, void m;
  }
  assert.equal(dynamic, 1, 'a new variable-named handler must be classified here by hand');
  assert.ok(WRITE_EVENTS.has('pinMessage') && WRITE_EVENTS.has('unpinMessage'));
});
