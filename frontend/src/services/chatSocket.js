import { backendBaseUrl, backendWsUrl } from "../constants/constants";

const cleanBaseUrl = backendBaseUrl.replace(/\/+$/, "");
const cleanWsUrl = backendWsUrl.replace(/\/+$/, "");
const ACK_TIMEOUT = 5000;
export const MAX_MESSAGE_LENGTH = 4000;

export function createChatSocket(roomName, {
  accessToken, onMessage, onHistory, onTyping, onConnect, onDisconnect,
} = {}) {
  const wsUrl = `${cleanWsUrl}/ws/chat/${roomName}/`;
  const pending = new Map();
  let socket;
  let closed = false;
  let ready = false;
  let reconnectTimer;
  let pingTimer;
  let pongTimer;
  let attempts = 0;

  function settle(id, result, error) {
    const request = pending.get(id);
    if (!request) return;
    clearTimeout(request.timer);
    pending.delete(id);
    if (error) request.reject(error);
    else request.resolve(result);
  }

  function stopHeartbeat() {
    clearInterval(pingTimer);
    clearTimeout(pongTimer);
  }

  function connect() {
    socket = new WebSocket(wsUrl);
    const current = socket;
    const send = (data) => current.send(JSON.stringify(data));

    current.onmessage = (event) => {
      if (closed) return;
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      switch (data?.type) {
        case "auth_required":
          send({ type: "authenticate", accessToken });
          break;
        case "connection_established":
          ready = true;
          attempts = 0;
          send({ type: "fetch_history" });
          pingTimer = setInterval(() => {
            if (current.readyState !== WebSocket.OPEN) return;
            send({ type: "ping" });
            pongTimer = setTimeout(() => current.close(), 10000);
          }, 25000);
          onConnect?.();
          break;
        case "pong":
          clearTimeout(pongTimer);
          break;
        case "history":
          if (Array.isArray(data.messages)) onHistory?.(data.messages);
          break;
        case "chat_message":
          onMessage?.(data);
          break;
        case "typing":
          onTyping?.(data);
          break;
        case "ack":
          if (data.message?.id === data.id) settle(data.id, data.message);
          break;
        case "error":
          if (data.code === "temporary_error") settle(data.id, null);
          else settle(data.id, null, new Error(data.message));
          break;
        default:
          break;
      }
    };

    current.onclose = (event) => {
      ready = false;
      stopHeartbeat();
      for (const id of pending.keys()) settle(id, null);
      if (closed) return;
      onDisconnect?.(event.code);
      if (event.code === 1008) return;
      const delay = Math.min(30000, 1000 * 2 ** attempts++);
      reconnectTimer = setTimeout(connect, delay * (0.5 + Math.random() * 0.5));
    };
  }

  connect();

  return {
    send(payload) {
      if (!ready || socket.readyState !== WebSocket.OPEN) return Promise.resolve(null);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => settle(payload.id, null), ACK_TIMEOUT);
        pending.set(payload.id, { resolve, reject, timer });
        try {
          socket.send(JSON.stringify({ ...payload, type: "chat_message" }));
        } catch {
          settle(payload.id, null);
        }
      });
    },
    close() {
      closed = true;
      stopHeartbeat();
      clearTimeout(reconnectTimer);
      for (const id of pending.keys()) settle(id, null, new Error("Conversation closed"));
      socket.close();
    },
  };
}

function chatMessagesUrl(room) {
  return cleanBaseUrl + (room === "world" ? "/api/messages/" : `/api/chats/${room}/messages/`);
}

function authorizationHeaders(accessToken) {
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

export async function fetchChatHistory(room, accessToken, signal) {
  const response = await fetch(chatMessagesUrl(room), {
    headers: authorizationHeaders(accessToken),
    signal,
  });
  if (!response.ok) throw new Error("Chat history could not be loaded");
  const history = await response.json();
  return history.messages;
}

export async function sendChatMessage(socket, room, payload, accessToken) {
  const acknowledged = await socket?.send(payload);
  if (acknowledged) return acknowledged;

  const response = await fetch(chatMessagesUrl(room), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authorizationHeaders(accessToken) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || "Message could not be sent");
  }
  const result = await response.json();
  return room === "world" ? result : result.message;
}

export function mergeChatMessages(previous, received) {
  const byId = new Map(previous.map((message) => [message.id, message]));
  for (const message of received) byId.set(message.id, message);
  return [...byId.values()].sort((left, right) =>
    new Date(left.date) - new Date(right.date) || (left.id < right.id ? -1 : Number(left.id > right.id))
  );
}

/**
 * Formats timestamps into human-readable HH:MM AM/PM strings.
 */
export function formatMessageTime(dateObj) {
  if (!dateObj) return "";
  try {
    const d = typeof dateObj === "string" || typeof dateObj === "number"
      ? new Date(dateObj)
      : dateObj?.toDate ? dateObj.toDate() : new Date(dateObj.seconds * 1000);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
  } catch (e) {
    // fallback
  }
  return "";
}
