import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

const TWITCH_VALIDATE_URL = "https://id.twitch.tv/oauth2/validate";
const SERVER_ACCESS_TOKEN_TTL_SECONDS = 900;
const TWITCH_USER_ID_PATTERN = /^\d{1,20}$/;

export type ValidatedTwitchUser = {
  userId: string;
  login: string;
  scopes: string[];
  expiresIn: number;
};

export type ServerAccessToken = {
  server_access_token: string;
  expires_in: number;
};

export type ServerAccessTokenClaims = {
  userId: string;
  expiresAt: number;
};

type ServerAccessTokenPayload = {
  v: 1;
  sub: string;
  iat: number;
  exp: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getServerAccessTokenSecret(): string {
  const secret = process.env.SERVER_ACCESS_TOKEN_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error(
      "SERVER_ACCESS_TOKEN_SECRET must be configured with at least 32 bytes.",
    );
  }
  return secret;
}

function sign(value: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(value).digest();
}

export async function validateTwitchAccessToken(
  accessToken: string,
): Promise<ValidatedTwitchUser | null> {
  const clientId = process.env.TWITCH_CLIENT_ID;
  if (!clientId) throw new Error("Twitch app client ID is not configured.");
  if (
    !accessToken ||
    accessToken.length > 4096 ||
    accessToken.trim() !== accessToken
  ) {
    return null;
  }

  const response = await fetch(TWITCH_VALIDATE_URL, {
    headers: { Authorization: `OAuth ${accessToken}` },
    cache: "no-store",
  });
  if (response.status === 401) return null;
  if (!response.ok) {
    console.error("Twitch access token validation failed:", response.status);
    throw new Error("Twitch access token validation failed.");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    console.error("Twitch access token validation returned invalid JSON:", error);
    throw new Error("Twitch access token validation returned an invalid response.");
  }
  if (
    !isRecord(body) ||
    typeof body.client_id !== "string" ||
    typeof body.user_id !== "string" ||
    !TWITCH_USER_ID_PATTERN.test(body.user_id) ||
    typeof body.login !== "string" ||
    !Array.isArray(body.scopes) ||
    !body.scopes.every((scope) => typeof scope === "string") ||
    typeof body.expires_in !== "number" ||
    !Number.isSafeInteger(body.expires_in) ||
    body.expires_in <= 0
  ) {
    console.error("Twitch access token validation returned an unexpected response.");
    throw new Error("Twitch access token validation returned an invalid response.");
  }

  if (body.client_id !== clientId) return null;

  return {
    userId: body.user_id,
    login: body.login,
    scopes: body.scopes,
    expiresIn: body.expires_in,
  };
}

export function createServerAccessToken(
  userId: string,
  now = Date.now(),
): ServerAccessToken {
  if (!TWITCH_USER_ID_PATTERN.test(userId)) {
    throw new Error("A valid Twitch user ID is required.");
  }

  const issuedAt = Math.floor(now / 1000);
  const payload: ServerAccessTokenPayload = {
    v: 1,
    sub: userId,
    iat: issuedAt,
    exp: issuedAt + SERVER_ACCESS_TOKEN_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signedValue = `v1.${encodedPayload}`;
  const signature = sign(signedValue, getServerAccessTokenSecret()).toString(
    "base64url",
  );

  return {
    server_access_token: `${signedValue}.${signature}`,
    expires_in: SERVER_ACCESS_TOKEN_TTL_SECONDS,
  };
}

export function validateServerAccessToken(
  token: string | null | undefined,
  now = Date.now(),
): ServerAccessTokenClaims | null {
  if (!token || token.length > 2048) return null;

  const [version, encodedPayload, encodedSignature, ...extra] = token.split(".");
  if (
    version !== "v1" ||
    !encodedPayload ||
    !encodedSignature ||
    extra.length > 0 ||
    !/^[A-Za-z0-9_-]+$/.test(encodedPayload) ||
    !/^[A-Za-z0-9_-]{43}$/.test(encodedSignature)
  ) {
    return null;
  }

  const signedValue = `${version}.${encodedPayload}`;
  const expectedSignature = sign(signedValue, getServerAccessTokenSecret());
  const receivedSignature = Buffer.from(encodedSignature, "base64url");
  if (
    receivedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(receivedSignature, expectedSignature)
  ) {
    return null;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (
    !isRecord(payload) ||
    payload.v !== 1 ||
    typeof payload.sub !== "string" ||
    !TWITCH_USER_ID_PATTERN.test(payload.sub) ||
    typeof payload.iat !== "number" ||
    !Number.isSafeInteger(payload.iat) ||
    typeof payload.exp !== "number" ||
    !Number.isSafeInteger(payload.exp)
  ) {
    return null;
  }

  const nowSeconds = Math.floor(now / 1000);
  if (
    payload.exp <= nowSeconds ||
    payload.iat > nowSeconds + 30 ||
    payload.exp <= payload.iat ||
    payload.exp - payload.iat > SERVER_ACCESS_TOKEN_TTL_SECONDS
  ) {
    return null;
  }

  return { userId: payload.sub, expiresAt: payload.exp };
}
