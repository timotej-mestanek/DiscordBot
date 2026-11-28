import { NextResponse } from "next/server";
import { getTopTwitchClip } from "@/lib/services/twitchPublic";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";

const CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(request: Request) {
  try {
    const clip = await getTopTwitchClip();
    return withTwitchCors(
      NextResponse.json(
        { clip },
        { headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  } catch (error) {
    console.error("Top-clip overlay request failed:", error);
    return withTwitchCors(
      NextResponse.json(
        { error: "Top klip se nepodařilo načíst." },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  }
}
