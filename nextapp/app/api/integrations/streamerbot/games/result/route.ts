import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { authorizeStreamerBotRequest, isTwitchLogin } from "@/lib/integrations/streamerbot";
import { changePointBalance } from "@/lib/points";
import { prisma } from "@/lib/prisma";

const MAX_AMOUNT = 1_000_000_000;
const MAX_DATABASE_INT = 2_147_483_647;

type Prize =
  | { type: "points"; amount: number }
  | { type: "eggs"; amount: number }
  | { type: "crate" }
  | { type: "key" };

type GameResult = {
  gameId: string;
  durationMs: number;
  winner: {
    userId: string;
    displayName: string;
    login: string;
    game: string;
    answer: string;
  };
  prize: Prize;
};

type AwardedPrize =
  | { type: "points"; amount: number; balance: number }
  | { type: "eggs"; amount: number; balance: number }
  | { type: "crate" | "key"; crateId: string; crateName: string; quantity: number };

class TwitchAccountNotLinkedError extends Error {}
class NoActiveSeasonCrateError extends Error {}
class PrizeBalanceLimitError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength &&
    !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

function isTwitchUserId(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,32}$/u.test(value);
}

function isAmount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_AMOUNT
  );
}

function parseGameResult(value: unknown): GameResult | null {
  if (
    !isRecord(value) ||
    !isText(value.gameId, 180) ||
    typeof value.durationMs !== "number" ||
    !Number.isSafeInteger(value.durationMs) ||
    value.durationMs < 0 ||
    value.durationMs > MAX_DATABASE_INT ||
    !isRecord(value.winner) ||
    !isTwitchUserId(value.winner.userId) ||
    !isText(value.winner.displayName, 80) ||
    !isTwitchLogin(value.winner.login) ||
    !isText(value.winner.game, 80) ||
    !isText(value.winner.answer, 500) ||
    !isRecord(value.prize)
  ) {
    return null;
  }

  let prize: Prize;
  if (
    (value.prize.type === "points" || value.prize.type === "eggs") &&
    isAmount(value.prize.amount)
  ) {
    prize = { type: value.prize.type, amount: value.prize.amount };
  } else if (value.prize.type === "crate" || value.prize.type === "key") {
    prize = { type: value.prize.type };
  } else {
    return null;
  }

  return {
    gameId: value.gameId.trim(),
    durationMs: value.durationMs,
    winner: {
      userId: value.winner.userId,
      displayName: value.winner.displayName.trim(),
      login: value.winner.login.toLowerCase(),
      game: value.winner.game.trim(),
      answer: value.winner.answer.trim(),
    },
    prize,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function POST(request: Request) {
  const authorization = authorizeStreamerBotRequest(request);
  if (authorization === "unconfigured") {
    console.error("Streamer.bot game reward integration is not configured.");
    return NextResponse.json(
      { error: "Streamer.bot integrácia nie je nakonfigurovaná." },
      { status: 503 },
    );
  }
  if (authorization === "unauthorized") {
    return NextResponse.json({ error: "Neplatná autorizácia." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatné JSON dáta." }, { status: 400 });
  }

  const input = parseGameResult(body);
  if (!input) {
    return NextResponse.json(
      { error: "Neplatný výsledok hry alebo odmena." },
      { status: 400 },
    );
  }

  try {
    const awarded = await prisma.$transaction<AwardedPrize>(async (transaction) => {
      await transaction.streamerBotGameResult.create({
        data: {
          game_id: input.gameId,
          twitch_user_id: input.winner.userId,
          twitch_user_login: input.winner.login,
          winner_display_name: input.winner.displayName,
          game: input.winner.game,
          answer: input.winner.answer,
          duration_ms: input.durationMs,
          prize_type: input.prize.type,
          prize_amount:
            input.prize.type === "points" || input.prize.type === "eggs"
              ? input.prize.amount
              : null,
        },
      });

      const twitchIdentity = await transaction.oAuthIdentity.findUnique({
        where: {
          provider_provider_user_id: {
            provider: "twitch",
            provider_user_id: input.winner.userId,
          },
        },
        select: { account_id: true },
      });
      const accountId = twitchIdentity?.account_id ?? null;

      let prizeAwarded: AwardedPrize;
      if (input.prize.type === "points") {
        const currentBalance =
          (
            await transaction.twitchCustomPointBalance.findUnique({
              where: { twitch_user_id: input.winner.userId },
              select: { points: true },
            })
          )?.points ?? 0;
        if (input.prize.amount > MAX_DATABASE_INT - currentBalance) {
          throw new PrizeBalanceLimitError();
        }

        await changePointBalance(
          transaction,
          "twitch_custom",
          input.winner.userId,
          input.prize.amount,
          `Streamer.bot game prize: ${input.winner.game}`,
          null,
          `game-reward:${input.gameId}`,
          input.winner.login,
        );
        const balance = await transaction.twitchCustomPointBalance.findUniqueOrThrow({
          where: { twitch_user_id: input.winner.userId },
          select: { points: true },
        });
        prizeAwarded = {
          type: "points",
          amount: input.prize.amount,
          balance: balance.points,
        };
      } else {
        if (!accountId) {
          throw new TwitchAccountNotLinkedError();
        }

        if (input.prize.type === "eggs") {
          const account = await transaction.webAccount.findUnique({
            where: { id: accountId },
            select: { golden_eggs: true },
          });
          if (!account) throw new TwitchAccountNotLinkedError();
          if (input.prize.amount > MAX_DATABASE_INT - account.golden_eggs) {
            throw new PrizeBalanceLimitError();
          }

          const updated = await transaction.webAccount.update({
            where: { id: accountId },
            data: { golden_eggs: { increment: input.prize.amount } },
            select: { golden_eggs: true },
          });
          prizeAwarded = {
            type: "eggs",
            amount: input.prize.amount,
            balance: updated.golden_eggs,
          };
        } else {
          const now = new Date();
          const crates = await transaction.blackMarketCrate.findMany({
            where: {
              active: true,
              ends_at: { gt: now },
              OR: [{ starts_at: null }, { starts_at: { lte: now } }],
              ...(input.prize.type === "key" ? { requires_key: true } : {}),
            },
            select: { id: true, name: true },
          });
          if (crates.length === 0) throw new NoActiveSeasonCrateError();

          const crate = crates[randomInt(crates.length)];
          const currentQuantity =
            input.prize.type === "crate"
              ? (
                  await transaction.blackMarketCrateInventory.findUnique({
                    where: {
                      account_id_crate_id: {
                        account_id: accountId,
                        crate_id: crate.id,
                      },
                    },
                    select: { quantity: true },
                  })
                )?.quantity ?? 0
              : (
                  await transaction.blackMarketKeyInventory.findUnique({
                    where: {
                      account_id_crate_id: {
                        account_id: accountId,
                        crate_id: crate.id,
                      },
                    },
                    select: { quantity: true },
                  })
                )?.quantity ?? 0;
          if (currentQuantity >= MAX_DATABASE_INT) {
            throw new PrizeBalanceLimitError();
          }

          const inventory =
            input.prize.type === "crate"
              ? await transaction.blackMarketCrateInventory.upsert({
                  where: {
                    account_id_crate_id: { account_id: accountId, crate_id: crate.id },
                  },
                  create: { account_id: accountId, crate_id: crate.id, quantity: 1 },
                  update: { quantity: { increment: 1 } },
                  select: { quantity: true },
                })
              : await transaction.blackMarketKeyInventory.upsert({
                  where: {
                    account_id_crate_id: { account_id: accountId, crate_id: crate.id },
                  },
                  create: { account_id: accountId, crate_id: crate.id, quantity: 1 },
                  update: { quantity: { increment: 1 } },
                  select: { quantity: true },
                });

          await transaction.streamerBotGameResult.update({
            where: { game_id: input.gameId },
            data: { prize_crate_id: crate.id },
          });

          prizeAwarded = {
            type: input.prize.type,
            crateId: crate.id,
            crateName: crate.name,
            quantity: inventory.quantity,
          };
        }
      }

      await transaction.adminAuditLog.create({
        data: {
          target_account_id: accountId,
          action: "streamerbot.game.rewarded",
          details: {
            gameId: input.gameId,
            durationMs: input.durationMs,
            winner: {
              userId: input.winner.userId,
              displayName: input.winner.displayName,
              login: input.winner.login,
              game: input.winner.game,
              answer: input.winner.answer,
            },
            prize: prizeAwarded,
          },
        },
      });

      return prizeAwarded;
    });

    return NextResponse.json({ ok: true, duplicate: false, gameId: input.gameId, awarded });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const existing = await prisma.streamerBotGameResult.findUnique({
        where: { game_id: input.gameId },
        select: { game_id: true },
      });
      if (existing) {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          gameId: input.gameId,
        });
      }
    }
    if (error instanceof TwitchAccountNotLinkedError) {
      return NextResponse.json(
        { error: "Používateľ musí mať prepojený Twitch účet." },
        { status: 404 },
      );
    }
    if (error instanceof NoActiveSeasonCrateError) {
      return NextResponse.json(
        { error: "Nie je dostupná žiadna aktívna season bedňa pre túto odmenu." },
        { status: 409 },
      );
    }
    if (error instanceof PrizeBalanceLimitError) {
      return NextResponse.json(
        { error: "Zostatok používateľa by prekročil maximálnu hodnotu." },
        { status: 409 },
      );
    }

    console.error("Streamer.bot game reward failed:", input.gameId, error);
    return NextResponse.json(
      { error: "Odmenu za hru sa nepodarilo prideliť." },
      { status: 500 },
    );
  }
}
