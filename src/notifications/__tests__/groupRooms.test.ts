import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ObjectId } from 'mongodb';

import { groupsOf } from '../../lib/groupRooms.js';

const group = new ObjectId();
const dm = new ObjectId();

function fakeDb(rows: { chatId: string; chatType?: string }[]) {
  const chats = [
    { _id: group, chatType: 'Group' },
    { _id: dm, chatType: 'DM' },
  ];
  return {
    chatParticipants: () => ({ find: () => ({ toArray: async () => rows }) }),
    chats: () => ({
      find: (f: { _id: { $in: ObjectId[] }; chatType: string }) => ({
        toArray: async () => chats.filter((c) => f._id.$in.some((i) => i.equals(c._id)) && c.chatType === f.chatType),
      }),
    }),
  } as never;
}

test('a member joins the group room whatever chatType their participant row carries', async () => {
  for (const chatType of ['Group', 'Groups', undefined]) {
    const got = await groupsOf(fakeDb([{ chatId: group.toString(), chatType }]), 'u1');
    assert.deepEqual(got.map((c) => String(c._id)), [group.toString()]);
  }
});

test('direct chats and junk ids are not group rooms', async () => {
  const got = await groupsOf(fakeDb([{ chatId: dm.toString() }, { chatId: 'not-an-id' }]), 'u1');
  assert.deepEqual(got, []);
  assert.deepEqual(await groupsOf(fakeDb([]), 'u1'), []);
});
