import { NextResponse } from "next/server";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";
import { getPointRanking } from "@/lib/points";

export const dynamic = "force-dynamic";

const CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(request: Request) {
  try {
    const [overall, twitch, discord] = await Promise.all([
      getPointRanking("overall", 10),
      getPointRanking("twitch", 10),
      getPointRanking("discord", 10),
    ]);

    return withTwitchCors(
      NextResponse.json(
        {
          overall,
          twitch,
          discord,
          updatedAt: new Date().toISOString(),
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      ),
      request,
      CORS,
    );
  } catch (error) {
    console.error("Point ranking endpoint failed:", error);
    return withTwitchCors(
      NextResponse.json(
        { error: "Could not load point rankings." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      ),
      request,
      CORS,
    );
  }
}
