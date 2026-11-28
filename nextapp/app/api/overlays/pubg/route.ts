import { NextResponse } from "next/server";
import { getCachedPubgDailyStats } from "@/lib/services/pubg";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";

const CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(request: Request) {
  const player = new URL(request.url).searchParams.get("player")?.trim();
  if (!player || player.length > 32 || /[^\p{L}\p{N}_-]/u.test(player)) {
    return withTwitchCors(
      NextResponse.json(
        { error: "Zadej platný PUBG nickname." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  }

  try {
    const stats = await getCachedPubgDailyStats(player);
    return withTwitchCors(
      NextResponse.json(
        { stats },
        { headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  } catch (error) {
    console.error("PUBG overlay request failed:", error);
    return withTwitchCors(
      NextResponse.json(
        { error: "PUBG statistiky se nepodařilo načíst." },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  }
}
