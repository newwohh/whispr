import { describe, it, expect } from "bun:test";
import { handleHttpRequest } from "../src/app";
import { getTokensForUser, registerUser } from "../src/services/auth";
import type { ChatMessage } from "../src/types";

function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

describe("ChatAPITests", () => {
  it("GET /api/health should return healthy status and mongo stats", async () => {
    const req = new Request("http://localhost:8000/api/health/");
    const res = await handleHttpRequest(req);
    expect(res.status).toBe(200);

    const data = await json<{ status: string; websocket_support: boolean; mongodb: { status: string } }>(res);
    expect(data.status).toBe("healthy");
    expect(data.websocket_support).toBe(true);
    expect(data.mongodb).toBeDefined();
    expect(data.mongodb.status).toBe("connected");
  });

  it("POST & GET /api/messages/ world chat messages", async () => {
    const postReq = new Request("http://localhost:8000/api/messages/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "testuser",
        message: "Test world chat message from Bun",
      }),
    });
    const postRes = await handleHttpRequest(postReq);
    expect(postRes.status).toBe(201);
    const postData = await json<ChatMessage>(postRes);
    expect(postData.text).toBe("Test world chat message from Bun");
    expect(postData.senderId).toBe("testuser");

    const getReq = new Request("http://localhost:8000/api/messages/");
    const getRes = await handleHttpRequest(getReq);
    expect(getRes.status).toBe(200);
    const getData = await json<{ room: string; messages: ChatMessage[] }>(getRes);
    expect(getData.room).toBe("world");
    expect(Array.isArray(getData.messages)).toBe(true);
    expect(getData.messages.some((m) => m.text === "Test world chat message from Bun")).toBe(true);
  });

  it("POST & GET /api/chats/:room_id/messages/ for room discussion", async () => {
    const roomId = "public-general_discussion_bun_" + Date.now();

    const postReq = new Request(`http://localhost:8000/api/chats/${roomId}/messages/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        senderId: "testuser",
        text: "Hello room from Bun!",
      }),
    });
    const postRes = await handleHttpRequest(postReq);
    expect(postRes.status).toBe(201);
    const postData = await json<{ status: string; message: ChatMessage }>(postRes);
    expect(postData.status).toBe("success");
    expect(postData.message.text).toBe("Hello room from Bun!");

    const getReq = new Request(`http://localhost:8000/api/chats/${roomId}/messages/`);
    const getRes = await handleHttpRequest(getReq);
    expect(getRes.status).toBe(200);
    const getData = await json<{ room_id: string; messages: ChatMessage[] }>(getRes);
    expect(getData.room_id).toBe(roomId);
    expect(getData.messages.some((m) => m.text === "Hello room from Bun!")).toBe(true);
  });

  it("authorizes direct messages using the signed account and isolates other users", async () => {
    const [sender, recipient, outsider] = await Promise.all(["sender", "recipient", "outsider"].map((name) =>
      registerUser({ email: `${name}-${crypto.randomUUID()}@example.com`, name, password: "local-test-password" })
    ));
    const access = async (account: typeof sender) => `Bearer ${(await getTokensForUser(account)).access}`;
    const url = `http://localhost:8000/api/chats/direct/${recipient.id}/messages/`;
    const body = JSON.stringify({ senderId: outsider.id, text: "Private DM from Bun" });
    const post = await handleHttpRequest(new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: await access(sender) },
      body,
    }));
    expect(post.status).toBe(201);
    const saved = await json<{ room_id: string; message: ChatMessage }>(post);
    expect(saved.message.senderId).toBe(String(sender.id));
    expect(saved.message.recipientId).toBe(String(recipient.id));

    const reverseUrl = `http://localhost:8000/api/chats/direct/${sender.id}/messages/`;
    const reader = await handleHttpRequest(new Request(reverseUrl, { headers: { Authorization: await access(recipient) } }));
    expect((await json<{ messages: ChatMessage[] }>(reader)).messages).toHaveLength(1);
    expect((await handleHttpRequest(new Request(url))).status).toBe(401);
    const refresh = (await getTokensForUser(recipient)).refresh;
    expect((await handleHttpRequest(new Request(reverseUrl, { headers: { Authorization: `Bearer ${refresh}` } }))).status).toBe(401);

    const other = await handleHttpRequest(new Request(url, { headers: { Authorization: await access(outsider) } }));
    expect((await json<{ messages: ChatMessage[] }>(other)).messages).toHaveLength(0);
    const raw = `http://localhost:8000/api/chats/${saved.room_id}/messages/`;
    expect((await handleHttpRequest(new Request(raw))).status).toBe(404);
  });

  it("POST /api/signup/ and /api/login/ flow", async () => {
    const uniqueEmail = `bun_signup_${Date.now()}@example.com`;
    const signupReq = new Request("http://localhost:8000/api/signup/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: uniqueEmail,
        name: "Bun Guy",
        password: "REDACTED_CONFIGURE_LOCALLY",
        password2: "REDACTED_CONFIGURE_LOCALLY",
        tc: "True",
      }),
    });
    const signupRes = await handleHttpRequest(signupReq);
    expect(signupRes.status).toBe(201);
    const signupData = await json<{ message: string; token: unknown }>(signupRes);
    expect(signupData.message).toBe("success");
    expect(signupData.token).toBeDefined();

    const loginReq = new Request("http://localhost:8000/api/login/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: uniqueEmail,
        password: "REDACTED_CONFIGURE_LOCALLY",
      }),
    });
    const loginRes = await handleHttpRequest(loginReq);
    expect(loginRes.status).toBe(200);
    const loginData = await json<{ msg: string; user: { email: string }; token: unknown; users: unknown }>(loginRes);
    expect(loginData.msg).toBe("login success");
    expect(loginData.user.email).toBe(uniqueEmail);
    expect(loginData.token).toBeDefined();
    expect(Array.isArray(loginData.users)).toBe(true);
  });
});
