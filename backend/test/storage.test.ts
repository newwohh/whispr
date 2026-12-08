import { describe, it, expect } from "bun:test";
import {
  saveMessage,
  getMessages,
  getUserConversations,
  MessageConflictError,
  checkMongoConnection,
} from "../src/db/mongodb";

import { directRoom } from "../src/services/chat";

describe("MongoStorageTests", () => {
  it("should save and retrieve messages", async () => {
    const room = "test_bun_storage_" + Date.now();
    const msg = await saveMessage({
      room_id: room,
      sender_id: "test-user",
      text: "Hello Bun test!",
      recipient_id: "bob",
    });

    expect(msg.id).toBeDefined();
    expect(msg.senderId).toBe("test-user");
    expect(msg.text).toBe("Hello Bun test!");

    const messages = await getMessages(room);
    expect(messages.length).toBeGreaterThanOrEqual(1);
    expect(messages[0].text).toBe("Hello Bun test!");
  });

  it("should generate deterministic direct room id regardless of user order", () => {
    expect(directRoom(1, 23)).toBe(directRoom(23, 1));
    expect(directRoom(1, 23)).not.toBe(directRoom(12, 3));
  });

  it("returns the same stored message for concurrent retries and rejects conflicting IDs", async () => {
    const room = "public-retries";
    const params = { room_id: room, sender_id: "alice", text: "Retry me", message_id: crypto.randomUUID() };
    const [first, retry] = await Promise.all([saveMessage(params), saveMessage(params)]);
    expect(retry).toEqual(first);
    await expect(saveMessage({ ...params, text: "Different" })).rejects.toBeInstanceOf(MessageConflictError);
    expect((await getMessages(room)).filter((message) => message.id === params.message_id)).toHaveLength(1);
  });

  it("should list user conversations", async () => {
    const uniqueRoom = "room_conv_" + Date.now();
    await saveMessage({
      room_id: uniqueRoom,
      sender_id: "userA",
      text: "Hi B from Bun",
      recipient_id: "userB",
    });

    const convs = await getUserConversations("userA");
    expect(convs.some((c) => c.room_id === uniqueRoom)).toBe(true);
  });

  it("should check mongo connection health", async () => {
    const health = await checkMongoConnection();
    expect(health.status).toBe("connected");
    expect(health.database).toBe("whispr");
    expect(typeof health.message_count).toBe("number");
  });
});
