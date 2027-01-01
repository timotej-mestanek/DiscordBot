import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getTwitchLiveStatus } from "@/lib/services/twitchPublic";
import { isWheelConfig, isWheelTestMode } from "@/lib/wheels";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: Request) {
  try {
    const testMode = isWheelTestMode();
    const searchParams = new URL(request.url).searchParams;
    const requestedGameId =
      [...searchParams.entries()].find(([key]) => key.toLowerCase() === "gameid")?.[1] ??
      null;
    let gameId: string | null = null;
    let gameName: string | null = null;

    if (requestedGameId !== null) {
      if (!/^\d{1,32}$/.test(requestedGameId)) {
        return NextResponse.json(
          { error: "Neplatné Twitch game ID.", code: "INVALID_GAME_ID" },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }
      gameId = requestedGameId;
    } else if (!testMode) {
      const liveStatus = await getTwitchLiveStatus();
      if (!liveStatus.isLive || !liveStatus.gameId || !liveStatus.gameName) {
        return NextResponse.json(
          {
            error: "Stream je offline alebo nemá aktívnu Twitch hru.",
            code: "STREAM_OFFLINE",
          },
          { status: 409, headers: { "Cache-Control": "no-store" } },
        );
      }
      gameId = liveStatus.gameId;
      gameName = liveStatus.gameName;
    }

    let profile;
    if (gameId) {
      profile = await prisma.wheelProfile.findUnique({
        where: { id: `game:${gameId}` },
      });
    } else {
      const profiles = await prisma.wheelProfile.findMany({
        where: { kind: "game" },
        orderBy: [{ game_name: "asc" }, { id: "asc" }],
      });
      profile = profiles.find(
        (candidate) =>
          candidate.kind === "game" &&
          candidate.game_id &&
          candidate.game_name &&
          isWheelConfig(candidate.config, "game") &&
          candidate.config.enabled,
      ) ?? null;
    }

    if (!profile) {
      return NextResponse.json(
        {
          error: gameId
            ? `Hra s Twitch game ID ${gameId} nemá podporované herné koleso.`
            : "Nemá sa zapnuté žiadne herné koleso.",
          code: "GAME_NOT_SUPPORTED",
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (
      profile.kind !== "game" ||
      !profile.game_id ||
      !profile.game_name ||
      !isWheelConfig(profile.config, "game")
    ) {
      return NextResponse.json(
        {
          error: "Konfigurácia herného kolesa nie je platná.",
          code: "WHEEL_CONFIG_INVALID",
        },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!profile.config.enabled) {
      return NextResponse.json(
        {
          error: `Hra ${profile.game_name} nemá zapnuté herné koleso.`,
          code: "GAME_NOT_SUPPORTED",
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!gameName) gameName = profile.game_name;
    const maxSpins = profile.config.maxSpins ?? 0;
    const usedSliceIds = new Set(
      (
        await prisma.wheelSpin.findMany({
          where: {
            profile_id: profile.id,
            ...(profile.reset_at
              ? { created_at: { gt: profile.reset_at } }
              : {}),
          },
          select: { sequence: true },
        })
      ).flatMap((spin) => {
        if (!Array.isArray(spin.sequence)) return [];
        const segment = spin.sequence[0];
        return isRecord(segment) && typeof segment.selectedSliceId === "string"
          ? [segment.selectedSliceId]
          : [];
      }),
    );

    const remainingSlices = profile.config.slices.filter(
      (slice) => !usedSliceIds.has(slice.id),
    );
    const remainingWeight = remainingSlices.reduce(
      (total, slice) => total + Math.round(slice.probability * 100),
      0,
    );
    const drops = remainingSlices.map((slice) => ({
      id: slice.id,
      label: slice.label,
      color: slice.color,
      probability:
        remainingWeight === 0
          ? 0
          : Math.round((Math.round(slice.probability * 100) / remainingWeight) * 10000) /
            100,
      pointsAward: slice.pointsAward ?? null,
    }));

    return NextResponse.json(
      {
        ok: true,
        game: {
          id: profile.game_id,
          name: gameName,
        },
        wheel: {
          title: profile.config.title,
          pointMode: profile.config.pointMode,
          pointCost: profile.config.pointCost,
          maxSpins,
          spinCount: profile.spin_count,
          remainingSpins: Math.max(
            0,
            maxSpins - profile.spin_count,
          ),
        },
        drops,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Wheel drops lookup failed:", error);
    return NextResponse.json(
      {
        error: "Výhry herného kolesa sa nepodarilo načítať.",
        code: "WHEEL_DROPS_LOOKUP_FAILED",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
