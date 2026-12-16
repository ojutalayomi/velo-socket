import { ObjectId } from "mongodb";

type User = {
  name: string;
  id: number;
}

export type ReadReceipt = {
  _id: ObjectId;
  messageId: string;
  userId: string;
  chatId: string;
  /** Null until that user has actually read the message. */
  readAt: string | null;
}

export type Reaction ={
  _id: ObjectId,
  messageId: string,
  userId: string,
  reaction: string,
  timestamp: string
}

export enum AccountType {
  HUMAN = "human",
  ORGANIZATION = "organization",
  BOT = "bot",
}

export type Theme = "system" | "light" | "dark";

export type ChatType = 'Personal' | 'DM' | 'Group' | 'Channels';

export type MessageType =
  | "Text"
  | "Image"
  | "Video"
  | "Audio"
  | "File"
  | "Location"
  | "Contact"
  | "Sticker"
  | "Poll"
  | "Call"
  | "VoiceNote"
  | "PollResponse"
  | "PollEnd"
  | "PollResult"
  | "PollResult"
  | "AnimatedGIF"
  | "Announcement"
  | "Link"
  | "Markdown";

export type UserSchema = {
  _id: ObjectId,
  bio?: string,
  confirmationToken?: string,
  coverPhoto?: string,
  dob?: string,
  displayPicture?: string,
  email: string,
  firstname: string,
  followers?: number,
  following?: number,
  isEmailConfirmed: boolean,
  suspended?: boolean,
  isFollowing?: boolean,
  isPrivate?: boolean,
  lastLogin?: string,
  lastname: string,
  lastResetAttempt?: {
    [x: string]: string
  },
  lastSeen?: string,
  lastUpdate?: string[],
  location?: string,
  loginToken?: string,
  name: string,
  noOfUpdates: number,
  password: string,
  password_reset_time?: string,
  providers: Record<string, {
    id: string | undefined;
    lastUsed: string;
  }>;
  resetAttempts: number,
  resetToken?: string,
  resetTokenExpiry?: number,
  signUpCount: number,
  theme: Theme,
  time: string,
  userId: string,
  username: string,
  verified: boolean,
  website?: string,
  accountType: AccountType,
};

export type DndWindow = {
  enabled: boolean;
  /** Local time in `HH:mm`, inclusive. */
  start: string;
  /** Local time in `HH:mm`, exclusive. */
  end: string;
  /** IANA time zone, e.g. `Europe/London`. */
  timezone: string;
}

export type NotificationPreferences = {
  messages: boolean;
  mentions: boolean;
  follows: boolean;
  calls: boolean;
  dnd: DndWindow;
  hideMessagePreview: boolean;
}

export type UserSettings = {
  _id?: ObjectId;
  userId?: string;
  notifications?: NotificationPreferences;
  twoFactorAuth: boolean;
  loginAlerts: boolean;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  showReadReceipts: boolean;
  showTypingStatus: boolean;
}

export type BlockedUser = {
  _id: ObjectId;
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export type NotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'follow_request'
  | 'follow_accepted'
  | 'mention'
  | 'share';

export type NotificationTarget = 'post' | 'comment' | 'chat_message' | 'user' | 'status';

export type NotificationActor = {
  id: string;
  name: string;
  username: string;
  displayPicture: string;
  verified: boolean;
};

export type InAppNotification = {
  _id?: ObjectId;
  userId: string;
  actorId: string;
  actor: NotificationActor;
  type: NotificationType;
  targetType: NotificationTarget;
  targetId: string;
  groupKey: string;
  dedupeKey: string;
  url: string;
  snippet?: string;
  chatId?: string;
  chatType?: string;
  createdAt: Date;
  readAt: Date | null;
};

/** A follow waiting for the approval of a private account (collection Follow_Requests). */
export type FollowRequestSchema = {
  requesterId: string;
  targetId: string;
  time: string;
};

export type FollowersSchema = {
  followerId: string,
  followedId: string,
  time: string,
  follow?: true,
}

export type TokensSchema = {
  _id: ObjectId,
  userId: string,
  token: string,
  deviceInfo: object,
  createdAt: string,
  expiresAt: string,
}

export type VideoSchema = {
  _id: ObjectId,
  userId: string,
  video: string,
}

/** A post, comment or share as stored: who wrote it is the UserId alone (profiles come from accounts). */
export type PostSchema = {
  _id: ObjectId;
  UserId: string;
  TimeOfPost: string;
  Visibility: 'everyone' | 'friends' | 'me' | 'none';
  Caption: string;
  Image: string[];
  IsFollowing: boolean;
  NoOfLikes: number;
  Liked: boolean;
  NoOfComment: number;
  NoOfShares: number;
  NoOfBookmarks: number;
  Bookmarked: boolean;
  PostID: string;
  Code: string;
  WhoCanComment: 'everyone' | 'friends' | 'none';
  Shared: boolean;
  Type: "post" | "comment" | "repost" | "quote";
  ParentId: string;
  OriginalPostId?: string;
}

export interface PostInfo {
  _id: ObjectId;
  postId: string;
  userId: string;
  /** Denormalized for MongoDB `$text` on Posts_Bookmarks. */
  searchText?: string;
}

export type PostBookmarkSchema = PostInfo
export type PostLikesSchema = PostInfo

export type StatusMediaType = 'image' | 'video' | 'audio' | 'text';
export type StatusVisibility = 'followers' | 'everyone';

export type StatusSchema = {
  _id: ObjectId;
  userId: string;
  mediaUrl: string;
  mediaKey: string;
  mediaType: StatusMediaType;
  caption: string;
  text?: string;
  background?: string;
  durationSec?: number;
  createdAt: string;
  expiresAt: string;
  /** Date-typed copy of `expiresAt`, used by the TTL index. */
  expiresAtDate?: Date;
  visibility: StatusVisibility;
  mentions?: { userId: string; username: string }[];
}

export type StatusLikeSchema = {
  _id: ObjectId;
  statusId: string;
  ownerId: string;
  userId: string;
  createdAt: string;
}

export type StatusViewerSchema = {
  _id: ObjectId;
  statusId: string;
  ownerId: string;
  viewerId: string;
  viewedAt: string;
}

export type ChatParticipant = {
  _id: ObjectId;
  chatId: string;
  lastMessageId: string;
  unreadCount: number;
  favorite: boolean;
  pinned: boolean;
  deleted: boolean;
  archived: boolean;
  chatSettings: ChatSettings;
  displayPicture: string;
  userId: string;
  chatType: ChatType;
}

export type ChatSettings = {
  // General settings
  isMuted: boolean;
  isPinned: boolean;
  isArchived: boolean;
  notificationSound?: string; // Path to a sound file
  notificationVolume?: number; // Volume level (0-100)
  wallpaper?: string; // Path to an image file
  theme: 'light' | 'dark';

  // Specific to group chats
  isPrivate?: boolean;
  members?: string[]; // List of user IDs
  adminIds?: string[]; // List of admin user IDs

  // Specific to direct messages
  isBlocked: boolean;
  lastSeen: string; // Timestamp of the last time the user was online
}

export type ChatAttributes = {
  _id?: ObjectId; // Or string depending on your chat ID format
  name: string;
  lastMessage: string;
  timestamp: string; // Consider using a specific date/time type library
  unread: boolean;
  chatId?: string; // Optional chat ID
  chatType: ChatType;
  participants?: User[]; // Separate type for participants
  chatSettings?: ChatSettings; // Separate type for settings
  messageId?: string;
  senderId?: number; // Or string depending on your user ID format
  messageContent?: string;
  messageType: MessageType;
  isRead?: boolean;
  reactions?: any[]; // Consider a specific type if needed
  attachments?: any[]; // Consider a specific type if needed
  favorite?: boolean;
  pinned: boolean;
  deleted: boolean;
  archived: boolean;
  lastUpdated: string; // Consider using a specific date/time type library
}

export type NewChatResponse = {
  _id?: string | ObjectId | undefined; // Assuming ObjectId is converted to string
  name: string;
  lastMessageId: string;
  timestamp: string;
  unreadCounts: { [participantId: string]: number };
  chatType: ChatType;
  participants: string[];
  chatSettings: ChatSettings
  lastUpdated: Date | string | undefined;
  displayPicture?: string,
}

export type NewChat = {
  _id?: string | ObjectId | undefined; // Assuming ObjectId is converted to string
  id?: string;
  name: { [id: string]: string };
  chatType: ChatType;
  groupDescription: string;
  groupDisplayPicture: string;
  participants: string[]; // Assuming participants are represented by their IDs
  participantsImg?: { [participantId: string]: string };
  lastMessageId: string; // Assuming ObjectId is converted to string
  unreadCounts: { [participantId: string]: number };
  favorite: boolean;
  pinned: boolean;
  deleted: boolean;
  archived: boolean;
  lastUpdated?: Date | undefined;
  timestamp?: Date | undefined;
}

export type NewChatSettings = {
  _id: ObjectId; // Assuming ObjectId is converted to string
  chatId: ObjectId; // Reference to the chat in Chats collection

  // General settings
  isMuted: boolean;
  isPinned: boolean;
  isArchived: boolean;
  notificationSound: string; // Path to a sound file
  notificationVolume: number; // Volume level (0-100)
  wallpaper: string; // Path to an image file
  theme: 'light' | 'dark';

  // Specific to group chats
  members: string[]; // List of user IDs

  // Specific to direct messages
  isBlocked: boolean;
  lastSeen: string; // ISO timestamp of the last time the user was online
}

export type msgStatus = 'sending' | 'sent' | 'delivered' | 'failed';

export type Attachment = {
  key: string;
  name: string; // File name (e.g., "image.png")
  type: string; // MIME type (e.g., "image/png")
  data?: number[]; // File content as an array of bytes (Uint8Array converted to number[])
  url?: string;
  size?: number;
  lastModified?: string;
};

export type AttachmentSchema = {
  _id: ObjectId;
  url: string;
  key: string;
  name: string; // File name (e.g., "image.png")
  type: string; // MIME type (e.g., "image/png")
  size: number;
  uploadedAt: string;
};

export type Mention = {
  userId: string;
  username: string;
};

export type MentionNotification = {
  messageId: string;
  chatId: string;
  chatType: ChatType;
  mentionedBy: {
    userId: string;
    username: string;
    displayPicture: string;
  };
  content: string;
  timestamp: string;
};

export interface Message {
  _id?: ObjectId | string;
  chatId: string;
  sender: {
    id: string;
    name: string;
    displayPicture: string;
    username: string;
    verified: boolean;
  };
  receiverId: string;
  content: string;
  timestamp: string;
  /** Set when the message is deleted/edited or its reactions change; drives `since` syncs. */
  updatedAt?: string;
  isRead?: { [participantId: string]: boolean }; // Object with participant IDs as keys and their read status as values
  chatType: ChatType;
  messageType: MessageType;
  reactions: Reaction[];
  quotedMessageId: string;
  status: msgStatus;
  mentions?: Mention[];
  /** Set on copies created by forwarding. */
  forwarded?: boolean;
  /** Set on replies to someone's status; always built by the server from the status itself. */
  statusReply?: StatusReplyPreview;
  /** Photo, video or voice note that can be opened once per recipient; its file is never in the payload. */
  viewOnce?: boolean;
  /** Ids of the people who have opened it. */
  viewOnceOpenedBy?: string[];
  /** The file has been deleted (everyone opened it, or 24 hours passed). */
  viewOnceGone?: boolean;
}

/** What a reply to a status shows above it in the chat: a snapshot of the status. */
export interface StatusReplyPreview {
  statusId: string;
  ownerId: string;
  mediaType: StatusMediaType;
  /** A photo or video's file, for the thumbnail. */
  thumbUrl?: string;
  /** The words of a text status. */
  text?: string;
  background?: string;
  caption?: string;
  /** When the status itself disappears. */
  expiresAt: string;
}

export interface MessageAttributes extends Message {
  _id: string;
  attachments: Attachment[];
}

export interface MessageSchema extends Message {
  _id: ObjectId;
  attachments: string[];
}

export interface MessageAttributesClient extends MessageAttributes {
  isRead: { [participantId: string]: boolean }; // Object with participant IDs as keys and their read status as values
}

export interface Err {
  [x: string]: string
}

export type Schema = {
  _id?: ObjectId,
  time?: string,
  userId?: string,
  firstname?: string,
  lastname?: string,
  email?: string,
  username?: string,
  password?: string,
  displayPicture?: string,
  isEmailConfirmed?: true,
  confirmationToken?: null,
  signUpCount?: 1,
  lastLogin?: string,
  loginToken?: string,
  lastResetAttempt?: {
    [x: string]: string
  },
  resetAttempts?: 6,
  password_reset_time?: string,
  theme?: string,
  verified?: true,
  followers?: [],
  following?: [],
  bio?: string,
  coverPhoto?: string,
  dob?: string,
  lastUpdate?: string[],
  location?: string,
  noOfUpdates?: 9,
  website?: string,
  resetToken?: string,
  resetTokenExpiry?: number,
  name?: string
}

export type AllChats = {
  chats: ChatData[],
  chatSettings: {
    [key: string]: NewChatSettings;
  };
  messages?: (MessageAttributesClient)[],
  requestId: string
}

export type Participant = {
  _id: ObjectId;
  lastMessageId: string;
  unreadCount: number;
  favorite: boolean;
  pinned: boolean;
  deleted: boolean;
  archived: boolean;
  chatSettings: NewChatSettings;
  displayPicture: string;
  userId: string;
  chatId: string;
  chatType: ChatType;
}

export type NewChat_ = {
  chat: ChatData;
  requestId: string;
}

export type ChatData = {
  _id: ObjectId;
  name: {
      [id: string]: string
  };
  chatType: ChatType;
  participants: Participant[];
  groupDescription: string;
  groupDisplayPicture: string;
  verified: boolean;
  adminIds: string[];
  isPrivate: boolean;
  /** Announcement mode: only admins may post. */
  onlyAdminsCanSend?: boolean;
  /** Messages pinned for everyone in the chat, newest first. */
  pinnedMessages?: { messageId: string; pinnedBy: string; pinnedAt: string }[];
  lastMessageId: string;
  timestamp: string;
  lastUpdated: string;
}

export type ConvoType = {
  id: string;
  type: string;
  name: string;
  lastMessage: string;
  timestamp: string;
  unread: number;
  displayPicture: string;
  description: string;
  verified: boolean;
  favorite: boolean,
  pinned: boolean,
  deleted: boolean,
  archived: boolean,
  lastUpdated: string,
  participants: string[],
  online: boolean,
  isTyping: {
    [x: string]: boolean
  }
}

export enum Visibility {
  Everyone = 'everyone',
  Friends = 'friends',
  None = 'none',
}

export enum CommentPermission {
  Everyone = 'everyone',
  Friends = 'friends',
  None = 'none',
}

export type BlogPost = {
  _id: ObjectId;
  UserId: string;
  DisplayPicture: string;
  NameOfPoster: string;
  Verified: boolean;
  TimeOfPost: string;
  Visibility: 'everyone' | 'friends' | 'me';
  Caption: string;
  Image: string[];
  /** Set from the first link in `Image` when the post is made; "none" when it has no media. */
  MediaKind?: 'image' | 'video' | 'none';
  NoOfLikes: number;
  Liked: boolean;
  NoOfComment: number;
  NoOfShares: number;
  NoOfBookmarks: number;
  Bookmarked: boolean;
  Username: string;
  PostID: string;
  Code: string;
  WhoCanComment: 'everyone' | 'friends' | 'none';
  /** Set while the post is waiting for its publish time; removed when it goes live. */
  scheduledFor?: string;
  /** A GIF or sticker from KLIPY, kept as a link. */
  Gif?: PostGif;
  Shared: boolean;
  Type: "post" | "comment" | "repost" | "quote";
  ParentId: string;
  IsFollowing: boolean;
  Poll?: import('./lib/postExtras.js').PollData;
  Location?: import('./lib/postExtras.js').PostLocation;
}

export interface SharedBlogPost extends BlogPost {
  OriginalPostId: string; // Reference to the original post
}

export interface Post {
  post: BlogPost;
  message: string;
}

export interface Comment {
  comment: BlogPost;
  message: string;
}
export interface ConvoType1 extends ConvoType {
  userId: string,
  convo: boolean
}
export type hook<P = any, Q = boolean, R = boolean> = {
  payload: P,
  suspense: Q,
  exit: R
}
// export const ConvoType: Partial<hook<Partial<ConvoType>>> = {
//   payload: {},
//   suspense: false
// };
export type ReactionType = {
  type: 'like' | 'bookmark' | 'unlike' | 'unbookmark';
  key: 'NoOfLikes' | 'NoOfBookmarks';
  value: 'inc' | 'dec',
  postId: string;
};

export interface PostGif {
  provider: 'klipy';
  kind: 'gifs' | 'stickers';
  slug: string;
  url: string;
  title?: string;
  width?: number;
  height?: number;
}
