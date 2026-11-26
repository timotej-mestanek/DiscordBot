import { NextRequest, NextResponse } from "next/server";
import {
  arePrivatePageCredentialsValid,
  createPrivatePageToken,
  getPrivatePageAuthConfig,
  PRIVATE_PAGE_COOKIE,
  PRIVATE_PAGE_COOKIE_TTL_SECONDS,
} from "@/lib/private-page-auth";

function noStoreJson(body: object, status: number) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function POST(request: NextRequest) {
  const config = getPrivatePageAuthConfig();
  if (!config) {
    console.error(
      "Private page auth requires PRIVATE_PAGE_USERNAME, PRIVATE_PAGE_PASSWORD, and a PRIVATE_PAGE_COOKIE_SECRET of at least 32 bytes.",
    );
    return noStoreJson(
      { error: "Private page authentication is not configured." },
      500,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "Invalid request body." }, 400);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("username" in body) ||
    typeof body.username !== "string" ||
    !("password" in body) ||
    typeof body.password !== "string"
  ) {
    return noStoreJson({ error: "Invalid request body." }, 400);
  }

  if (
    !arePrivatePageCredentialsValid(body.username, body.password, config)
  ) {
    return noStoreJson({ error: "Invalid username or password." }, 401);
  }

  const response = noStoreJson({ ok: true }, 200);
  response.cookies.set(
    PRIVATE_PAGE_COOKIE,
    createPrivatePageToken(config.cookieSecret),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/api/private",
      maxAge: PRIVATE_PAGE_COOKIE_TTL_SECONDS,
    },
  );
  return response;
}
