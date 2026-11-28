import { NextResponse } from "next/server";
import { getCachedCurrentPlayback } from "@/lib/services/spotifyService";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";

const CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(request: Request) {
  try {
    const playback = await getCachedCurrentPlayback();
    return withTwitchCors(
      NextResponse.json(
        { playback },
        { headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  } catch (error) {
    console.error("Now-playing overlay request failed:", error);
    return withTwitchCors(
      NextResponse.json(
        { error: "Aktuální skladbu se nepodařilo načíst." },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  }
}
