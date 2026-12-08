import { findUserById } from "../db/sqlite";
import { verifyAccessToken } from "./auth";

export const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_LENGTH = 200;

export function historyLimit(value: unknown) {
  const limit = Number(value);
  return Number.isSafeInteger(limit) && limit > 0
    ? Math.min(limit, MAX_HISTORY_LENGTH)
    : 100;
}

export function isPublicRoom(room: unknown): room is string {
  return typeof room === "string" && (room === "world" || /^public-[a-zA-Z0-9_-]{1,64}$/.test(room));
}

export function accountId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export async function chatSession(token: string | undefined) {
  const claims = token ? await verifyAccessToken(token) : null;
  const id = accountId(claims?.user_id);
  if (id === null || claims?.token_type !== "access" || typeof claims.exp !== "number") return null;
  const user = findUserById(id);
  return user?.is_active ? { account: user.id, expiresAt: claims.exp * 1000 } : null;
}

export function directRoom(sender: number, recipient: number) {
  return `dm-${Math.min(sender, recipient)}-${Math.max(sender, recipient)}`;
}

export function messageFields(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const { text, message, id } = body as Record<string, unknown>;
  const content = text ?? message;
  if (typeof content !== "string" || !content.trim() || content.length > MAX_MESSAGE_LENGTH) return null;
  if (id !== undefined && (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) return null;
  return { text: content.trim(), message_id: id };
}

export function publicName(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : "Anonymous";
}
