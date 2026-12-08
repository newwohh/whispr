import { createRemoteJWKSet, jwtVerify } from "jose";
import { CONFIG } from "../config";

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function verifyGoogleCredential(credential: string) {
  try {
    const { payload } = await jwtVerify(credential, googleKeys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: CONFIG.GOOGLE_OAUTH_CLIENT_ID,
      algorithms: ["RS256"],
      requiredClaims: ["sub", "iat", "exp"],
      maxTokenAge: "1h",
    });
    if (!payload.sub || payload.email_verified !== true || typeof payload.email !== "string") return null;
    if (payload.azp !== undefined && payload.azp !== CONFIG.GOOGLE_OAUTH_CLIENT_ID) return null;

    const email = payload.email.trim().toLowerCase();
    if (!email || email.length > 255) return null;
    const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 200) : "";
    return { subject: payload.sub, email, name: name || "Google User" };
  } catch {
    return null;
  }
}
