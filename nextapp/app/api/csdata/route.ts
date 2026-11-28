import { store } from "@/lib/store"
import type { GSIData } from "@/types/gsi"
import { NextResponse } from "next/server"
import { twitchCorsOptions, withTwitchCors } from "@/lib/http/twitch-cors"

const CORS = { methods: "GET, OPTIONS" };

export async function POST(request: Request) {
  const data = (await request.json()) as GSIData

  store.latest = data
  store.updatedAt = Date.now()

  return NextResponse.json({ ok: true })
}

export function OPTIONS(request: Request) {
  return twitchCorsOptions(request, CORS);
}

export async function GET(request: Request) {
  return withTwitchCors(
    NextResponse.json(
      {
        updatedAt: store.updatedAt,
        data: store.latest,
      },
      { headers: { "Cache-Control": "no-store" } },
    ),
    request,
    CORS,
  )
}