import { ObjectId } from 'mongodb';

import type { MongoDBClient } from '../mongodb.js';

/**
 * The group chats a user belongs to. Whether a chat is a group is read from the chat itself: the
 * `chatType` copied onto a participant row is not reliable (some older rows say "Groups"), and a
 * member whose row does not match never joins the group's room, so a call to the group never rings.
 */
export async function groupsOf(
  db: Pick<MongoDBClient, 'chatParticipants' | 'chats'>,
  userId: string
) {
  const rows = await db.chatParticipants().find({ userId }, { projection: { chatId: 1 } }).toArray();
  const chatIds = rows.map((row) => row.chatId).filter((id) => ObjectId.isValid(id));
  if (chatIds.length === 0) return [];
  return db.chats().find({ _id: { $in: chatIds.map((id) => new ObjectId(id)) }, chatType: 'Group' }).toArray();
}

