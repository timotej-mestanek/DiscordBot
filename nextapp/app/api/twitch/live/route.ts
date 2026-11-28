import { NextResponse } from "next/server";
import { getTwitchLiveStatus } from "@/lib/services/twitchPublic";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";

const CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(request: Request) {
  try {
    const status = await getTwitchLiveStatus();
    return withTwitchCors(
      NextResponse.json(status, {
        headers: { "Cache-Control": "no-store" },
      }),
      request,
      CORS,
    );
  } catch (error) {
    console.error("Twitch live status endpoint failed:", error);
    return withTwitchCors(
      NextResponse.json(
        { error: "Stav streamu se nepodařilo ověřit." },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  }
}
