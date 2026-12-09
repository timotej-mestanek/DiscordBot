import { NextResponse } from "next/server";
import { authorizeStreamerBotRequest } from "@/lib/integrations/streamerbot";
import { getTwitchLiveStatus } from "@/lib/services/twitchPublic";

export async function GET(request: Request) {
  const authorization = authorizeStreamerBotRequest(request);
  if (authorization === "unconfigured") {
    console.error("Streamer.bot Twitch status integration is not configured.");
    return NextResponse.json(
      { error: "Streamer.bot integrácia nie je nakonfigurovaná." },
      { status: 503 },
    );
  }
  if (authorization === "unauthorized") {
    return NextResponse.json({ error: "Neplatná autorizácia." }, { status: 401 });
  }

  try {
    const status = await getTwitchLiveStatus();
    const broadcasterLogin =
      process.env.TWITCH_BROADCASTER_LOGIN?.trim() || "n4jtik";
    return NextResponse.json(
      { ...status, broadcasterLogin },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Streamer.bot Twitch status lookup failed:", error);
    return NextResponse.json(
      { error: "Twitch stream status sa nepodarilo načítať." },
      { status: 502 },
    );
  }
}
