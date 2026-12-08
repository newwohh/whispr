import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { findUserById } from "../db/sqlite";
import { getMessages, getUserConversations, MessageConflictError, saveMessage } from "../db/mongodb";
import { accountId, chatSession, directRoom, historyLimit, isPublicRoom, messageFields, publicName } from "../services/chat";
import { publishMessage } from "../websocket/pubsub";

export const chatRouter = new Hono();
chatRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
chatRouter.use("*", bodyLimit({ maxSize: 32 * 1024 }));

async function authenticatedAccount(c: Context) {
  const session = await chatSession(c.req.header("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]);
  return session?.account;
}

async function persist(c: Context, room: string, body: unknown, senderId: string, recipientId?: string) {
  const fields = messageFields(body);
  if (!fields) return c.json({ error: "Invalid message text or ID" }, 400);
  try {
    const message = await saveMessage({ ...fields, room_id: room, sender_id: senderId, recipient_id: recipientId });
    publishMessage(message);
    return message;
  } catch (error) {
    if (error instanceof MessageConflictError) return c.json({ error: error.message }, 409);
    throw error;
  }
}

chatRouter.get("/messages", async (c) => {
  const room = c.req.query("room") || "world";
  if (!isPublicRoom(room)) return c.json({ error: "Room not found" }, 404);
  return c.json({ room, messages: await getMessages(room, historyLimit(c.req.query("limit"))) });
});

chatRouter.post("/messages", async (c) => {
  const body = await c.req.json().catch(() => null);
  const room = body?.room ?? body?.room_id ?? "world";
  if (!isPublicRoom(room)) return c.json({ error: "Room not found" }, 404);
  const message = await persist(c, room, body, publicName(body?.username ?? body?.senderId));
  return message instanceof Response ? message : c.json(message, 201);
});

chatRouter.get("/chats", async (c) => {
  const account = await authenticatedAccount(c);
  if (!account) return c.json({ error: "Sign in required" }, 401);
  const conversations = await getUserConversations(String(account), true);
  return c.json({ conversations });
});

chatRouter.get("/chats/:room_id/messages", async (c) => {
  const room = c.req.param("room_id");
  if (!isPublicRoom(room)) return c.json({ error: "Room not found" }, 404);
  return c.json({ room_id: room, messages: await getMessages(room, historyLimit(c.req.query("limit"))) });
});

chatRouter.post("/chats/:room_id/messages", async (c) => {
  const room = c.req.param("room_id");
  if (!isPublicRoom(room)) return c.json({ error: "Room not found" }, 404);
  const body = await c.req.json().catch(() => null);
  const message = await persist(c, room, body, publicName(body?.username ?? body?.senderId));
  return message instanceof Response ? message : c.json({ message, status: "success" }, 201);
});

chatRouter.get("/chats/direct/:other_user/messages", async (c) => {
  const account = await authenticatedAccount(c);
  if (!account) return c.json({ error: "Sign in required" }, 401);
  const recipient = accountId(c.req.param("other_user"));
  if (!recipient || recipient === account || !findUserById(recipient)?.is_active) {
    return c.json({ error: "Recipient not found" }, 404);
  }
  const room = directRoom(account, recipient);
  return c.json({
    room_id: room,
    participants: [String(account), String(recipient)],
    messages: await getMessages(room, historyLimit(c.req.query("limit"))),
  });
});

chatRouter.post("/chats/direct/:other_user/messages", async (c) => {
  const account = await authenticatedAccount(c);
  if (!account) return c.json({ error: "Sign in required" }, 401);
  const recipient = accountId(c.req.param("other_user"));
  if (!recipient || recipient === account || !findUserById(recipient)?.is_active) {
    return c.json({ error: "Recipient not found" }, 404);
  }
  const room = directRoom(account, recipient);
  const body = await c.req.json().catch(() => null);
  const message = await persist(c, room, body, String(account), String(recipient));
  return message instanceof Response ? message : c.json({ room_id: room, message, status: "success" }, 201);
});
