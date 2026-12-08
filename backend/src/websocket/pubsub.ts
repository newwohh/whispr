import type { Server } from "bun";
import Redis from "ioredis";
import type { ChatMessage, WebSocketSessionData } from "../types";
import { CONFIG } from "../config";
import { sanitizeGroupName } from "../db/mongodb";

const instanceId = crypto.randomUUID();
let bunServer: Server<WebSocketSessionData> | null = null;
let redisPub: Redis | null = null;
let redisSub: Redis | null = null;

export function setBunServer(server: Server<WebSocketSessionData>) {
  bunServer = server;
}

export function initRedisPubSub() {
  if (CONFIG.USE_IN_MEMORY_CHANNEL_LAYER) {
    return;
  }

  try {
    redisPub = new Redis(CONFIG.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: () => null, // don't spam if Redis isn't running
    });
    redisSub = new Redis(CONFIG.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: () => null,
    });

    redisPub.connect().catch(() => {
      // In-memory fallback if Redis fails to connect
      redisPub = null;
    });

    redisSub.connect().then(() => {
      redisSub?.psubscribe("whispr_v1_chat_*", (err) => {
        if (err) console.warn("Redis psubscribe warning:", err);
      });

      redisSub?.on("pmessage", (_pattern, channel, message) => {
        try {
          const { origin, payload } = JSON.parse(message);
          if (origin !== instanceId && typeof payload === "string") bunServer?.publish(channel, payload);
        } catch {
          console.warn("Invalid Redis chat event");
        }
      });
    }).catch(() => {
      redisSub = null;
    });
  } catch (err) {
    console.warn("Redis pub/sub initialization fallback to in-memory:", err);
  }
}

function broadcastToRoom(roomId: string, messageData: object) {
  const topic = sanitizeGroupName(roomId);
  const payloadStr = JSON.stringify(messageData);

  // Broadcast locally via Bun native pub/sub
  if (bunServer) {
    bunServer.publish(topic, payloadStr);
  }

  // Also publish to Redis if available
  if (redisPub && redisPub.status === "ready") {
    redisPub.publish(topic, JSON.stringify({ origin: instanceId, payload: payloadStr })).catch((e) => {
      console.warn("Redis publish error:", e);
    });
  }
}

export function publishMessage(message: ChatMessage) {
  broadcastToRoom(message.room_id, {
    ...message,
    type: "chat_message",
    message: message.text,
    username: message.senderId,
  });
}
