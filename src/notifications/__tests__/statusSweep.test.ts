import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sweepExpiredStatuses, type StatusSweepDeps } from '../../lib/statusSweep.js';

const OWNER = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);
const url = (key: string) => `https://post-s.s3.amazonaws.com/${key}`;

type Row = Record<string, unknown>;

function world(opts: { statuses: Row[]; posts?: Row[]; viewers?: Row[]; likes?: Row[]; failStorage?: boolean }) {
  const state = { statuses: [...opts.statuses], viewers: [...(opts.viewers ?? [])], likes: [...(opts.likes ?? [])], deleted: [] as string[][] };
  const idsIn = (f: Row, key: string) => ((f[key] as { $in: unknown[] }).$in ?? []);
  const deps: StatusSweepDeps = {
    statuses: {
      find: (f: Row) => ({
        limit: (n: number) => ({
          toArray: async () => state.statuses.filter((s) => String(s.expiresAt) <= String((f.expiresAt as { $lte: string }).$lte)).slice(0, n),
        }),
      }),
      findOne: async (f: Row) => {
        const nin = (f._id as { $nin: unknown[] }).$nin;
        return state.statuses.find((s) => s.mediaUrl === f.mediaUrl && !nin.includes(s._id)) ?? null;
      },
      deleteMany: async (f: Row) => {
        const ids = idsIn(f, '_id');
        const before = state.statuses.length;
        state.statuses = state.statuses.filter((s) => !ids.includes(s._id));
        return { deletedCount: before - state.statuses.length };
      },
    },
    statusViewers: { deleteMany: async (f: Row) => { const ids = idsIn(f, 'statusId'); state.viewers = state.viewers.filter((v) => !ids.includes(v.statusId)); return {}; } },
    statusLikes: { deleteMany: async (f: Row) => { const ids = idsIn(f, 'statusId'); state.likes = state.likes.filter((v) => !ids.includes(v.statusId)); return {}; } },
    posts: { findOne: async (f: Row) => (opts.posts ?? []).find((p) => p.Image === f.Image) ?? null },
    postsComments: { findOne: async () => null },
    postsShares: { findOne: async () => null },
    deleteObjects: async (_bucket, keys) => {
      if (opts.failStorage) throw new Error('s3 down');
      state.deleted.push(keys);
    },
  };
  return { deps, state };
}

const past = '2026-11-01T00:00:00.000Z';
const NOW = new Date('2026-11-29T00:00:00.000Z');
const status = (id: string, userId: string, key: string, expiresAt = past) => ({ _id: id, userId, mediaUrl: url(key), expiresAt });

test('removes an expired status with its views, likes and its own file', async () => {
  const key = `2026/11/1/${OWNER}/p.png`;
  const { deps, state } = world({
    statuses: [status('s1', OWNER, key), status('live', OWNER, `2026/11/1/${OWNER}/q.png`, '2099-01-01T00:00:00.000Z')],
    viewers: [{ statusId: 's1' }, { statusId: 'live' }],
    likes: [{ statusId: 's1' }],
  });
  assert.equal(await sweepExpiredStatuses(deps, NOW), 1);
  assert.deepEqual(state.deleted, [[key]]);
  assert.deepEqual(state.statuses.map((s) => s._id), ['live']);
  assert.deepEqual(state.viewers, [{ statusId: 'live' }]);
  assert.deepEqual(state.likes, []);
});

test("never deletes a file that is not the author's, or that something else still shows", async () => {
  const theirs = `2026/11/1/${OTHER}/x.png`;
  const mine = `2026/11/1/${OWNER}/y.png`;
  const { deps, state } = world({
    statuses: [status('s1', OWNER, theirs), status('s2', OWNER, mine), status('live', OWNER, mine, '2099-01-01T00:00:00.000Z')],
  });
  await sweepExpiredStatuses(deps, NOW);
  assert.deepEqual(state.deleted, []);
  assert.deepEqual(state.statuses.map((s) => s._id), ['live']);

  const w = world({ statuses: [status('s3', OWNER, mine)], posts: [{ Image: url(mine) }] });
  await sweepExpiredStatuses(w.deps, NOW);
  assert.deepEqual(w.state.deleted, []);
});

test('clears a forwarded copy and skips text statuses', async () => {
  const { deps, state } = world({
    statuses: [status('f', OWNER, 'status-forward/abc-pic.png'), { _id: 't', userId: OWNER, mediaUrl: '', expiresAt: past }],
  });
  assert.equal(await sweepExpiredStatuses(deps, NOW), 2);
  assert.deepEqual(state.deleted, [['status-forward/abc-pic.png']]);
});

test('leaves the batch for the next run when storage fails', async () => {
  const { deps, state } = world({ statuses: [status('s1', OWNER, `2026/11/1/${OWNER}/p.png`)], viewers: [{ statusId: 's1' }], failStorage: true });
  await assert.rejects(sweepExpiredStatuses(deps, NOW), /s3 down/);
  assert.equal(state.statuses.length, 1);
  assert.equal(state.viewers.length, 1);
});

test('works through a backlog bigger than one batch', async () => {
  const many = Array.from({ length: 5 }, (_, i) => status(`s${i}`, OWNER, `2026/11/1/${OWNER}/p${i}.png`));
  const { deps, state } = world({ statuses: many });
  assert.equal(await sweepExpiredStatuses(deps, NOW, 2), 5);
  assert.equal(state.statuses.length, 0);
});
