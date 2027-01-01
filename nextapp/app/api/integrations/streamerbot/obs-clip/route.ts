import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeStreamerBotRequest } from "@/lib/integrations/streamerbot";
import { publishStreamerBotSimpleData } from "@/lib/streamerbot-simple-data";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  const authorization = authorizeStreamerBotRequest(request);
  if (authorization === "unconfigured") {
    return NextResponse.json(
      { error: "Streamer.bot integrácia nie je nakonfigurovaná." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (authorization === "unauthorized") {
    return NextResponse.json(
      { error: "Neplatná autorizácia." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Neplatné dáta požiadavky." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isRecord(body)) {
    return NextResponse.json(
      { error: "Očakávajú sa údaje nickname a time." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const nickname =
    typeof body.nickname === "string" ? body.nickname.trim() : "";
  const time = body.time;
  const validTime =
    (typeof time === "string" &&
      time.trim().length > 0 &&
      time.length <= 80 &&
      !/[\u0000-\u001f\u007f]/u.test(time)) ||
    (typeof time === "number" && Number.isFinite(time));

  if (!/^[a-zA-Z0-9_]{1,25}$/u.test(nickname) || !validTime) {
    return NextResponse.json(
      { error: "Neplatné údaje nickname alebo time." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const eventId = randomUUID();
  try {
    const sent = await publishStreamerBotSimpleData({
      type: "simple-data",
      eventId,
      nickname,
      time: typeof time === "string" ? time.trim() : time,
    });
    if (!sent) {
      return NextResponse.json(
        { error: "Streamer.bot nie je pripojený cez WebSocket." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  } catch (error) {
    console.error("Streamer.bot simple data WebSocket send failed:", eventId, error);
    return NextResponse.json(
      { error: "Dáta sa nepodarilo odoslať do Streamer.bot." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, eventId },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}
