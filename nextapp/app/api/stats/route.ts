import { get_stats } from "@/lib/db/stats"
import { StatsMode } from "@/lib/types";
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors";

const CORS = { methods: "GET, OPTIONS" };

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode") || "fulltime";
  const limit = searchParams.get("limit");

  try {
    const data = await get_stats({
      mode: mode as StatsMode,
      limit: limit ? parseInt(limit) : undefined,
    });

    return withTwitchCors(Response.json({ data }), req, CORS);
  } catch (error) {
    console.error("Stats endpoint failed:", error);
    return withTwitchCors(
      Response.json({ error: "Could not load stats." }, { status: 500 }),
      req,
      CORS,
    );
  }
}