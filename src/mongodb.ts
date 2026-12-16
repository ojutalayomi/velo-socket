import { config } from 'dotenv';
config()
import { Db, MongoClient, ServerApiVersion } from 'mongodb';
import { AttachmentSchema, BlockedUser, ChatData, ChatParticipant, ChatSettings, FollowersSchema, FollowRequestSchema, InAppNotification, MessageSchema, PostBookmarkSchema, PostLikesSchema, PostSchema, Reaction, ReadReceipt, StatusLikeSchema, StatusSchema, StatusViewerSchema, TokensSchema, UserSchema, UserSettings, VideoSchema } from './types';

const uri = process.env.MONGOLINK || '';

if (!uri) {
  throw new Error('Please add your MongoDB URI to .env');
}

let client: MongoClient | null = null;
let clientPromise: Promise<MongoClient>;

const options = {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
  connectTimeoutMS: 60000,
  socketTimeoutMS: 60000,
  maxPoolSize: 50,
  minPoolSize: 5,
  maxIdleTimeMS: 60000,
  waitQueueTimeoutMS: 30000,
};

try {
  if (process.env.NODE_ENV === 'development') {
    // In development mode, use a global variable so that the value
    // is preserved across module reloads caused by HMR (Hot Module Replacement).
    let globalWithMongo = global as typeof globalThis & {
      _mongoClientPromise?: Promise<MongoClient>
    }

    if (!globalWithMongo._mongoClientPromise) {
      client = new MongoClient(uri, options);
      globalWithMongo._mongoClientPromise = client.connect();
    }
    clientPromise = globalWithMongo._mongoClientPromise;
  } else {
    // In production mode, it's best to not use a global variable.
    client = new MongoClient(uri, options);
    clientPromise = client.connect();
  }
} catch (err) {
  clientPromise = {} as unknown as Promise<MongoClient>
}

export async function getMongoClient() {
  if (!client || !client.connect) {
    client = await clientPromise;
  }
  return client;
}
/**
 * Client class for interacting with MongoDB collections
 */
export class MongoDBClient {
  private client!: MongoClient;
  private db!: Db;

  /**
   * Creates a new MongoDB client instance
   * @param dbName Database name from env vars or empty string
   */
  constructor(private dbName: string = process.env.MONGODB_DATABASE || '') {}

  /**
   * Initializes the MongoDB connection
   * @returns This client instance
   */
  async init() {
    this.client = await getMongoClient();
    this.db = this.client.db(this.dbName);
    return this;
  }

  /**
   * Gets the MongoDB database instance
   * @returns The database instance
   */
  async getDb() {
    return this.db;
  }

  /**
   * Gets the followers collection
   * @returns Collection for storing follower relationships
   */
  followers() {
    return this.db.collection<FollowersSchema>('Followers');
  }

  /** Follows waiting for a private account's approval. */
  followRequests() {
    return this.db.collection<FollowRequestSchema>('Follow_Requests');
  }

  /**
   * Gets the posts collection
   * @returns Collection for storing user posts
   */
  posts() {
    return this.db.collection<PostSchema>('Posts');
  }

  /**
   * Gets the post bookmarks collection
   * @returns Collection for storing bookmarked posts
   */
  postsBookmarks() {
    return this.db.collection<PostBookmarkSchema>('Posts_Bookmarks');
  }

  /**
   * Gets the post comments collection
   * @returns Collection for storing post comments
   */
  postsComments() {
    return this.db.collection<PostSchema>('Posts_Comments');
  }

  /**
   * Gets the post likes collection
   * @returns Collection for storing post likes
   */
  postsLikes() {
    return this.db.collection<PostLikesSchema>('Posts_Likes');
  }

  /**
   * Gets the post shares collection
   * @returns Collection for storing shared posts
   */
  postsShares() {
    return this.db.collection<PostSchema>('Posts_Shares');
  }

  /**
   * Gets the tokens collection
   * @returns Collection for storing authentication tokens
   */
  tokens() {
    return this.db.collection<TokensSchema>('Tokens');
  }

  /**
   * Gets the user feedback collection
   * @returns Collection for storing user feedback
   */
  userFeedback() {
    return this.db.collection('User_Feedback');
  }

  /**
   * Gets the users collection
   * @returns Collection for storing user profiles
   */
  users() {
    return this.db.collection<UserSchema>('Users');
  }

  /**
   * Gets the videos collection
   * @returns Collection for storing video content
   */
  videos() {
    return this.db.collection<VideoSchema>('Videos');
  }

  /**
   * Gets the chat messages collection
   * @returns Collection for storing chat messages
   */
  chatMessages() {
    return this.db.collection<MessageSchema>('Chat_Messages');
  }

  /**
   * Gets the chat settings collection
   * @returns Collection for storing chat configuration
   */
  chatSettings() {
    return this.db.collection<ChatSettings>('Chat_Settings');
  }

  /**
   * Gets the chat participants collection
   * @returns Collection for storing chat member info
   */
  chatParticipants() {
    return this.db.collection<ChatParticipant>('Chat_Participants');
  }

  /**
   * Gets the chats collection
   * @returns Collection for storing chat metadata
   */
  chats() {
    return this.db.collection<ChatData>('Chats');
  }

  /**
   * Gets the chat reactions collection
   * @returns Collection for storing message reactions
   */
  chatReactions() {
    return this.db.collection<Reaction>('Chat_Reactions');
  }

  /** Invite links of group chats. */
  chatInvites() {
    return this.db.collection<{ chatId: string }>('Chat_Invites');
  }

  /**
   * Gets the read receipts collection
   * @returns Collection for storing message read status
   */
  readReceipts() {
    return this.db.collection<ReadReceipt>('Chat_Read_Receipts');
  }

  /**
   * Gets the user settings collection
   * @returns Collection for storing user preferences
   */
  userSettings() {
    return this.db.collection<UserSettings>('User_Settings');
  }

  /**
   * Gets users blocked by (or blocking) other users.
   * @returns Collection used to suppress push notifications
   */
  blockedUsers() {
    return this.db.collection<BlockedUser>('Blocked_Users');
  }

  /**
   * Gets the in-app notification inbox collection.
   * @returns Collection for persisted notification events
   */
  notifications() {
    return this.db.collection<InAppNotification>('Notifications');
  }

  /**
   * Gets the subscriptions collection
   * @returns Collection for storing subscription data
   */
  subscriptions() {
    return this.db.collection('Subscriptions')
  }

  /**
   * Gets the files collection
   * @returns Collection for storing files
   */
  files() {
    return this.db.collection<AttachmentSchema>("Files");
  }

  statuses() {
    return this.db.collection<StatusSchema>("Statuses");
  }

  statusLikes() {
    return this.db.collection<StatusLikeSchema>('Status_Likes');
  }

  statusViewers() {
    return this.db.collection<StatusViewerSchema>("Status_Viewers");
  }
}

export async function getMongoDb(dbName: string = process.env.MONGODB_DATABASE || 'mydb') {
  const client = await getMongoClient();
  return client.db(dbName);
}

// For testing purposes
export async function closeMongoConnection() {
  if (client) {
    await client.close();
    client = null;
  }
}

export default clientPromise;
