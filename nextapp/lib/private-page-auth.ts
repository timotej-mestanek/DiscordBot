import { createHmac, timingSafeEqual } from "node:crypto";

export const PRIVATE_PAGE_COOKIE = "private_page_auth";
export const PRIVATE_PAGE_COOKIE_TTL_SECONDS = 60 * 60;

export type PrivatePageAuthConfig = {
  username: string;
  password: string;
  cookieSecret: string;
};

export function getPrivatePageAuthConfig(): PrivatePageAuthConfig | null {
  const username = process.env.PRIVATE_PAGE_USERNAME;
  const password = process.env.PRIVATE_PAGE_PASSWORD;
  const cookieSecret = process.env.PRIVATE_PAGE_COOKIE_SECRET;

  if (
    !username ||
    !password ||
    !cookieSecret ||
    Buffer.byteLength(cookieSecret) < 32
  ) {
    return null;
  }

  return { username, password, cookieSecret };
}

function safeCompare(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function arePrivatePageCredentialsValid(
  username: string,
  password: string,
  config: PrivatePageAuthConfig,
): boolean {
  const usernameMatches = safeCompare(username, config.username);
  const passwordMatches = safeCompare(password, config.password);
  return usernameMatches && passwordMatches;
}

export function createPrivatePageToken(
  cookieSecret: string,
  now = Date.now(),
): string {
  const expiresAt = Math.floor(now / 1000) + PRIVATE_PAGE_COOKIE_TTL_SECONDS;
  const payload = `v1:${expiresAt}`;
  const signature = createHmac("sha256", cookieSecret)
    .update(payload)
    .digest("base64url");

  return `v1.${expiresAt}.${signature}`;
}

export function isPrivatePageTokenValid(
  token: string | undefined,
  cookieSecret: string,
  now = Date.now(),
): boolean {
  if (!token) return false;

  const [version, expiresAtValue, signature, ...extra] = token.split(".");
  if (version !== "v1" || !expiresAtValue || !signature || extra.length > 0) {
    return false;
  }

  const expiresAt = Number(expiresAtValue);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) {
    return false;
  }

  const payload = `${version}:${expiresAtValue}`;
  const expectedSignature = createHmac("sha256", cookieSecret)
    .update(payload)
    .digest("base64url");

  return safeCompare(signature, expectedSignature);
}
