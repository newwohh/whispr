import { CONFIG } from "./config";
import { handleHttpRequest } from "./app";
import { upgradeChatSocket, websocketHandler } from "./websocket/handler";
import { setBunServer, initRedisPubSub } from "./websocket/pubsub";
import type { WebSocketSessionData } from "./types";

console.log(`Starting Whispr Bun Server on ${CONFIG.HOST}:${CONFIG.PORT}...`);

const server = Bun.serve<WebSocketSessionData>({
  port: CONFIG.PORT,
  hostname: CONFIG.HOST,
  fetch(req, server) {
    const url = new URL(req.url);

    if (url.pathname === "/ws/chat" || url.pathname.startsWith("/ws/chat/")) {
      return upgradeChatSocket(req, server);
    }

    // HTTP Request handling
    return handleHttpRequest(req);
  },
  websocket: websocketHandler,
});

setBunServer(server);
initRedisPubSub();

console.log(`🚀 Whispr Backend (Bun.js) listening on http://${server.hostname}:${server.port}`);
console.log(`📡 WebSocket endpoint available at ws://${server.hostname}:${server.port}/ws/chat/<room_name>/`);
