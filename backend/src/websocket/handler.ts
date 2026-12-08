import type { Server, ServerWebSocket } from "bun";
import { findUserById } from "../db/sqlite";
import { saveMessage, getMessages, MessageConflictError, sanitizeGroupName } from "../db/mongodb";
import { accountId, chatSession, directRoom, historyLimit, isPublicRoom, messageFields, publicName } from "../services/chat";
import type { WebSocketSessionData } from "../types";
import { publishMessage } from "./pubsub";

export function upgradeChatSocket(req: Request, server: Server<WebSocketSessionData>) {
  const path = new URL(req.url).pathname;
  const direct = path.match(/^\/ws\/chat\/direct\/([1-9]\d*)\/?$/);
  const namedRoom = path.match(/^\/ws\/chat(?:\/([\w-]+))?\/?$/);
  if (!direct && !namedRoom) return new Response("Room not found", { status: 404 });
  const directRecipient = direct ? accountId(direct[1]) : null;
  const room = namedRoom?.[1] ?? "world";
  if ((direct && !directRecipient) || (!direct && !isPublicRoom(room))) {
    return new Response("Room not found", { status: 404 });
  }
  const upgraded = server.upgrade(req, {
    data: { room, topic: sanitizeGroupName(room), directRecipient: directRecipient ?? undefined },
  });
  if (!upgraded) return new Response("WebSocket upgrade required", { status: 426, headers: { Upgrade: "websocket" } });
}

function send(ws: ServerWebSocket<WebSocketSessionData>, payload: object) {
  ws.send(JSON.stringify(payload));
}

function join(ws: ServerWebSocket<WebSocketSessionData>) {
  ws.subscribe(ws.data.topic);
  send(ws, {
    type: "connection_established",
    room: ws.data.room,
    message: `Connected to ${ws.data.room} chat room`,
  });
}

export const websocketHandler = {
  maxPayloadLength: 32 * 1024,
  idleTimeout: 60,
  closeOnBackpressureLimit: true,
  open(ws: ServerWebSocket<WebSocketSessionData>) {
    if (ws.data.directRecipient) {
      send(ws, { type: "auth_required" });
    } else {
      join(ws);
    }
  },

  async message(ws: ServerWebSocket<WebSocketSessionData>, raw: string | Buffer) {
    if (typeof raw !== "string") {
      ws.close(1003, "Text frames required");
      return;
    }

    let payload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      payload = parsed;
    } catch {
      send(ws, { type: "error", code: "invalid_json", message: "Invalid JSON format" });
      return;
    }
    const id = typeof payload.id === "string" && payload.id.length <= 128 ? payload.id : undefined;

    try {
      const { directRecipient } = ws.data;
      const sender = ws.data.account;
      if (directRecipient) {
        if (ws.data.authenticating) return;
        if (!sender) {
          if (payload.type !== "authenticate" || typeof payload.accessToken !== "string") {
            ws.close(1008, "Sign in required");
            return;
          }
          ws.data.authenticating = true;
          const session = await chatSession(payload.accessToken);
          if (!session || session.account === directRecipient || !findUserById(directRecipient)?.is_active) {
            ws.close(1008, "Conversation unavailable");
            return;
          }
          if (ws.readyState !== WebSocket.OPEN) return;
          ws.data.account = session.account;
          ws.data.expiresAt = session.expiresAt;
          ws.data.expiryTimer = setTimeout(() => ws.close(1008, "Session expired"), session.expiresAt - Date.now());
          ws.data.room = directRoom(session.account, directRecipient);
          ws.data.topic = sanitizeGroupName(ws.data.room);
          ws.data.authenticating = false;
          join(ws);
          return;
        }
        if (Date.now() >= (ws.data.expiresAt ?? 0) || !findUserById(sender)?.is_active) {
          ws.close(1008, "Session expired");
          return;
        }
      }

      const { room, topic } = ws.data;
      const senderId = sender === undefined ? publicName(payload.senderId ?? payload.username) : String(sender);
      switch (payload.type ?? "chat_message") {
        case "ping":
          send(ws, { type: "pong" });
          return;
        case "typing":
          ws.publish(topic, JSON.stringify({ type: "typing", username: senderId, is_typing: payload.is_typing !== false, room }));
          return;
        case "fetch_history":
          send(ws, { type: "history", room, messages: await getMessages(room, historyLimit(payload.limit)) });
          return;
        case "chat_message":
        case "message": {
          const fields = messageFields(payload);
          if (!fields) {
            send(ws, { type: "error", code: "invalid_message", id, message: "Invalid message text or ID" });
            return;
          }
          const saved = await saveMessage({
            ...fields,
            room_id: room,
            sender_id: senderId,
            recipient_id: directRecipient ? String(directRecipient) : null,
          });
          publishMessage(saved);
          send(ws, { type: "ack", id: saved.id, message: saved });
          return;
        }
        default:
          send(ws, { type: "error", code: "unknown_event", id, message: "Unknown WebSocket event" });
      }
    } catch (error) {
      if (!(error instanceof MessageConflictError)) console.error("WebSocket message processing failed", error);
      send(ws, error instanceof MessageConflictError
        ? { type: "error", code: "message_conflict", id, message: error.message }
        : { type: "error", code: "temporary_error", id, message: "Messaging service unavailable" });
    }
  },

  close(ws: ServerWebSocket<WebSocketSessionData>) {
    clearTimeout(ws.data.expiryTimer);
  },
};
