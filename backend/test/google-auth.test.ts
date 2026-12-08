import { expect, spyOn, test } from "bun:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { handleHttpRequest } from "../src/app";
import { CONFIG } from "../src/config";
import { createUser } from "../src/db/sqlite";
import { verifyAccessToken } from "../src/services/auth";

test("verifies Google sign-in and binds accounts by subject without linking by email", async () => {
  const clientId = CONFIG.GOOGLE_OAUTH_CLIENT_ID;
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = { ...await exportJWK(publicKey), kid: "test-google-key" };
  const fetchKeys = spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ keys: [key] }));

  async function login(credential: string) {
    return handleHttpRequest(new Request("http://localhost/api/login/google/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential }),
    }));
  }

  try {
    CONFIG.GOOGLE_OAUTH_CLIENT_ID = "";
    expect((await login("unused")).status).toBe(503);
    CONFIG.GOOGLE_OAUTH_CLIENT_ID = "whispr-test-client";
    const email = `${crypto.randomUUID()}@example.com`;

    function credential({ address = email, verified = true, audience = CONFIG.GOOGLE_OAUTH_CLIENT_ID } = {}) {
      return new SignJWT({ email: address, email_verified: verified, name: "Google Test" })
        .setProtectedHeader({ alg: "RS256", kid: key.kid })
        .setIssuer("https://accounts.google.com")
        .setAudience(audience)
        .setSubject("test-google-subject")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    }

    expect((await login(await credential({ audience: "another-client" }))).status).toBe(401);
    expect((await login(await credential({ verified: false }))).status).toBe(401);
    const existingEmail = `existing-${email}`;
    createUser(existingEmail, "Existing Account", "test-password-hash");
    expect((await login(await credential({ address: existingEmail }))).status).toBe(409);

    const created = await login(await credential());
    expect(created.status).toBe(200);
    const first = await created.json() as { user: { id: number }; token: { access: string } };
    expect((await verifyAccessToken(first.token.access))?.user_id).toBe(String(first.user.id));

    const returned = await login(await credential({ address: `changed-${email}` }));
    expect(returned.status).toBe(200);
    const next = await returned.json() as { user: { id: number } };
    expect(next.user.id).toBe(first.user.id);
  } finally {
    fetchKeys.mockRestore();
    CONFIG.GOOGLE_OAUTH_CLIENT_ID = clientId;
  }
});
