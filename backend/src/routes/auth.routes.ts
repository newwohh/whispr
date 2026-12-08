import { CONFIG } from "../config";
import type { UserRecord } from "../types";
import { verifyGoogleCredential } from "../services/google";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  authenticateUser,
  getTokensForUser,
  registerUser,
} from "../services/auth";
import { findOrCreateGoogleUser, findUserByEmail, getAllUsers, updateLastLogin } from "../db/sqlite";

export const authRouter = new Hono();

authRouter.post("/signup", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { email, name, password, password2, tc } = body;

  if (!email || !password || !name) {
    return c.json(
      {
        errors: {
          ...(!email ? { email: ["This field is required."] } : {}),
          ...(!name ? { name: ["This field is required."] } : {}),
          ...(!password ? { password: ["This field is required."] } : {}),
        },
      },
      400
    );
  }

  if (password !== password2) {
    return c.json(
      {
        errors: {
          non_field_errors: ["password not same"],
        },
      },
      400
    );
  }

  const existing = findUserByEmail(email);
  if (existing) {
    return c.json(
      {
        errors: {
          email: ["user with this Email already exists."],
        },
      },
      400
    );
  }

  try {
    const user = await registerUser({
      email,
      name,
      password,
      password2,
      tc: tc || "True",
    });

    const token = await getTokensForUser(user);
    return c.json(
      {
        token,
        message: "success",
      },
      201
    );
  } catch (err: any) {
    return c.json(
      {
        errors: {
          non_field_errors: [err?.message || "Registration failed"],
        },
      },
      400
    );
  }
});

authRouter.post("/login", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { email, password } = body;

  if (!email || !password) {
    return c.json(
      {
        errors: {
          ...(!email ? { email: ["This field is required."] } : {}),
          ...(!password ? { password: ["This field is required."] } : {}),
        },
      },
      400
    );
  }

  const user = await authenticateUser(email, password);

  if (!user) {
    return c.json(
      {
        errors: {
          non_field_errors: ["Email or Password not valid"],
        },
      },
      404
    );
  }

  return c.json(await loginResponse(user));
});

async function loginResponse(user: UserRecord) {
  return {
    token: await getTokensForUser(user),
    user: { id: user.id, username: user.email, email: user.email, name: user.name },
    users: getAllUsers(),
    msg: "login success",
  };
}

authRouter.post("/login/google", bodyLimit({ maxSize: 12 * 1024 }), async (c) => {
  if (!CONFIG.GOOGLE_OAUTH_CLIENT_ID) return c.json({ message: "Google sign-in is unavailable." }, 503);

  const body = await c.req.json().catch(() => null);
  const credential = body?.credential;
  if (typeof credential !== "string" || !credential || credential.length > 8192) {
    return c.json({ message: "Google credential is required." }, 400);
  }

  const identity = await verifyGoogleCredential(credential);
  if (!identity) return c.json({ message: "Google sign-in could not be verified." }, 401);

  const user = findOrCreateGoogleUser(identity.subject, identity.email, identity.name);
  if (!user) return c.json({ message: "An account already uses this email. Use its original sign-in method." }, 409);
  if (!user.is_active) return c.json({ message: "This account is inactive." }, 403);

  updateLastLogin(user.id);
  c.header("Cache-Control", "no-store");
  return c.json(await loginResponse(user));
});
