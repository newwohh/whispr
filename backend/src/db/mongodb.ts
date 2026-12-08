import { MongoClient, Db, MongoServerError } from "mongodb";
import { CONFIG } from "../config";
import type { ChatMessage, ChatConversation } from "../types";

let clientConnection: Promise<MongoClient> | undefined;
let databaseConnection: Promise<Db> | undefined;

export function getMongoClient(): Promise<MongoClient> {
  clientConnection ??= (async () => {
    const client = new MongoClient(CONFIG.MONGODB_URI, {
      serverSelectionTimeoutMS: 2000,
      connectTimeoutMS: 2000,
    });
    try {
      await client.connect();
      await client.db("admin").command({ ping: 1 });
      return client;
    } catch (error) {
      await client.close();
      clientConnection = undefined;
      throw error;
    }
  })();
  return clientConnection;
}

export function getMongoDb(): Promise<Db> {
  databaseConnection ??= (async () => {
    const client = await getMongoClient();
    const db = client.db(CONFIG.MONGODB_DB_NAME);
    await Promise.all(["", "direct_v1_", "public_v1_"].flatMap((prefix) => [
      db.collection(prefix + "messages").createIndex({ room_id: 1, created_at: -1, id: -1 }),
      db.collection(prefix + "messages").createIndex({ id: 1 }, { unique: true }),
      db.collection(prefix + "chats").createIndex({ room_id: 1 }, { unique: true }),
      db.collection(prefix + "chats").createIndex({ participants: 1 }),
    ]));
    return db;
  })().catch((error) => {
    databaseConnection = undefined;
    throw error;
  });
  return databaseConnection;
}

export class MessageConflictError extends Error {}

function roomCollectionPrefix(room: string) {
  if (room.startsWith("dm-")) return "direct_v1_";
  if (room.startsWith("public-")) return "public_v1_";
  return "";
}

export function sanitizeGroupName(name: string): string {
  const cleanName = String(name || "world").replace(/[^a-zA-Z0-9_\-\.]/g, "_");
  return `whispr_v1_chat_${cleanName}`;
}

function serializeDoc<T extends Record<string, any>>(doc: T | null): T | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  const result: Record<string, any> = {};

  for (const [key, value] of Object.entries(rest)) {
    if (value instanceof Date) {
      result[key] = value.toISOString();
    } else if (Array.isArray(value)) {
      result[key] = value.map((item) =>
        item instanceof Date ? item.toISOString() : typeof item === "object" && item !== null ? serializeDoc(item) : item
      );
    } else if (typeof value === "object" && value !== null) {
      result[key] = serializeDoc(value);
    } else {
      result[key] = value;
    }
  }

  return result as T;
}

export async function saveMessage(params: {
  room_id: string;
  sender_id: string;
  text: string;
  recipient_id?: string | null;
  message_id?: string | null;
}): Promise<ChatMessage> {
  const db = await getMongoDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const msgId = params.message_id || crypto.randomUUID();

  const messageDoc = {
    id: msgId,
    room_id: params.room_id,
    senderId: params.sender_id,
    recipientId: params.recipient_id || null,
    text: params.text,
    date: nowIso,
    created_at: now,
  };

  const prefix = roomCollectionPrefix(params.room_id);
  const messages = db.collection(prefix + "messages");
  let stored;
  try {
    stored = await messages.findOneAndUpdate(
      { id: msgId },
      { $setOnInsert: messageDoc },
      { upsert: true, returnDocument: "after" }
    );
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
    stored = await messages.findOne({ id: msgId });
  }
  if (!stored || stored.room_id !== params.room_id || stored.senderId !== params.sender_id ||
      (stored.recipientId ?? null) !== messageDoc.recipientId || stored.text !== params.text) {
    throw new MessageConflictError("Message ID is already in use");
  }

  // Participants list
  const participants = [params.sender_id];
  if (params.recipient_id && !participants.includes(params.recipient_id)) {
    participants.push(params.recipient_id);
  }

  const chats = db.collection(prefix + "chats");
  await chats.updateOne(
    { room_id: params.room_id },
    {
      $addToSet: { participants: { $each: participants } },
      $setOnInsert: {
        created_at: stored.created_at,
        room_type: params.room_id === "world" ? "world" : params.room_id.startsWith("dm-") ? "direct" : "public",
      },
    },
    { upsert: true }
  );
  await chats.updateOne(
    {
      room_id: params.room_id,
      $or: [
        { updated_at: { $exists: false } },
        { updated_at: { $lt: stored.created_at } },
        { updated_at: stored.created_at, "last_message.id": { $lt: msgId } },
      ],
    },
    { $set: {
      last_message: { id: msgId, text: stored.text, senderId: stored.senderId, date: stored.date },
      updated_at: stored.created_at,
    } }
  );

  return {
    id: msgId,
    room_id: stored.room_id,
    senderId: stored.senderId,
    recipientId: stored.recipientId ?? null,
    text: stored.text,
    date: stored.date,
  };
}

export async function getMessages(roomId: string, limit = 200, skip = 0): Promise<ChatMessage[]> {
  const db = await getMongoDb();
  const docs = await db.collection(roomCollectionPrefix(roomId) + "messages")
    .find({ room_id: roomId }, { projection: { _id: 0 } })
    .sort({ created_at: -1, id: -1 })
    .skip(skip)
    .limit(limit)
    .toArray();

  return docs.reverse().map((doc) => serializeDoc(doc) as unknown as ChatMessage);
}

export async function getUserConversations(username: string, direct = false): Promise<ChatConversation[]> {
  const db = await getMongoDb();
  const cursor = db
    .collection(direct ? "direct_v1_chats" : "chats")
    .find({ participants: username }, { projection: { _id: 0 } })
    .sort({ updated_at: -1 });

  const docs = await cursor.toArray();
  return docs.map((doc) => serializeDoc(doc) as unknown as ChatConversation);
}

export async function checkMongoConnection(): Promise<Record<string, any>> {
  try {
    const db = await getMongoDb();
    const msgCount = await db.collection("messages").countDocuments({});
    const chatCount = await db.collection("chats").countDocuments({});
    return {
      status: "connected",
      is_mock: false,
      database: CONFIG.MONGODB_DB_NAME,
      message_count: msgCount,
      chat_count: chatCount,
    };
  } catch (err: any) {
    return {
      status: "error",
      error: err?.message || String(err),
    };
  }
}
