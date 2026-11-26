import { NextRequest, NextResponse } from "next/server";
import {
  getPrivatePageAuthConfig,
  isPrivatePageTokenValid,
  PRIVATE_PAGE_COOKIE,
} from "@/lib/private-page-auth";

export async function GET(request: NextRequest) {
  const config = getPrivatePageAuthConfig();
  if (!config) {
    console.error(
      "Private page auth requires PRIVATE_PAGE_USERNAME, PRIVATE_PAGE_PASSWORD, and a PRIVATE_PAGE_COOKIE_SECRET of at least 32 bytes.",
    );
    return NextResponse.json(
      { error: "Private page authentication is not configured." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }

  const token = request.cookies.get(PRIVATE_PAGE_COOKIE)?.value;
  if (!isPrivatePageTokenValid(token, config.cookieSecret)) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { title: "Privátna stránka" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
