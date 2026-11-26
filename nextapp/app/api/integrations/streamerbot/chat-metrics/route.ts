import { NextResponse } from "next/server";
import { authorizeStreamerBotRequest } from "@/lib/integrations/streamerbot";
import { prisma } from "@/lib/prisma";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 1_000_000
  );
}

type ChatMetricInput = {
  userId: string;
  displayName: string;
  profanityCount: number;
  messageCount: number;
  wordCount?: number;
  emoteCount?: number;
  mentionCount?: number;
  replyCount?: number;
  commandCount?: number;
  linkCount?: number;
  questionCount?: number;
  capsCount?: number;
  isSubscriber?: boolean;
  isVip?: boolean;
  isModerator?: boolean;
};

type MinuteInput = {
  minute: string;
  messages: number;
};

function validMetric(value: unknown): value is ChatMetricInput {
  if (!isRecord(value)) {
    return false;
  }

  const wordCount = value.wordCount === undefined ? 0 : value.wordCount;
  const emoteCount = value.emoteCount === undefined ? 0 : value.emoteCount;
  const mentionCount = value.mentionCount === undefined ? 0 : value.mentionCount;
  const replyCount = value.replyCount === undefined ? 0 : value.replyCount;
  const commandCount = value.commandCount === undefined ? 0 : value.commandCount;
  const linkCount = value.linkCount === undefined ? 0 : value.linkCount;
  const questionCount = value.questionCount === undefined ? 0 : value.questionCount;
  const capsCount = value.capsCount === undefined ? 0 : value.capsCount;
  return (
    typeof value.userId === "string" &&
    /^\d{1,32}$/.test(value.userId) &&
    typeof value.displayName === "string" &&
    value.displayName.trim().length > 0 &&
    value.displayName.length <= 80 &&
    validCount(value.profanityCount) &&
    validCount(value.messageCount) &&
    validCount(wordCount) &&
    validCount(emoteCount) &&
    validCount(mentionCount) &&
    validCount(replyCount) &&
    validCount(commandCount) &&
    validCount(linkCount) &&
    validCount(questionCount) &&
    validCount(capsCount) &&
    (value.isSubscriber === undefined || typeof value.isSubscriber === "boolean") &&
    (value.isVip === undefined || typeof value.isVip === "boolean") &&
    (value.isModerator === undefined || typeof value.isModerator === "boolean") &&
    (value.profanityCount > 0 ||
      value.messageCount > 0 ||
      wordCount > 0 ||
      emoteCount > 0 ||
      mentionCount > 0 ||
      replyCount > 0 ||
      commandCount > 0 ||
      linkCount > 0 ||
      questionCount > 0 ||
      capsCount > 0)
  );
}

function validMinute(value: unknown): value is MinuteInput {
  if (
    !isRecord(value) ||
    typeof value.minute !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/.test(value.minute) ||
    !validCount(value.messages) ||
    value.messages === 0
  ) {
    return false;
  }

  const parsed = new Date(value.minute);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 19) === value.minute.slice(0, 19)
  );
}

export async function POST(request: Request) {
  const authorization = authorizeStreamerBotRequest(request);
  if (authorization === "unconfigured") {
    console.error("Streamer.bot chat metrics integration is not configured.");
    return NextResponse.json(
      { error: "Integrace není nakonfigurovaná." },
      { status: 503 },
    );
  }
  if (authorization === "unauthorized") {
    return NextResponse.json({ error: "Neplatná autorizace." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neplatná data požadavku." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Neplatné chat statistiky." }, { status: 400 });
  }

  if (
    typeof body.eventId !== "string" ||
    body.eventId.trim().length < 1 ||
    (body.platform !== "twitch" && body.platform !== "discord")
  ) {
    return NextResponse.json({ error: "Neplatné chat statistiky." }, { status: 400 });
  }

  const eventId = body.eventId;
  const platform = body.platform;
  const users: unknown[] = Array.isArray(body.users) ? body.users : [body];
  const isBatch = Array.isArray(body.users);
  const validUsers = users.filter(validMetric);
  const rawMinutes: unknown[] = Array.isArray(body.minutes) ? body.minutes : [];
  const validMinutes = rawMinutes.filter(validMinute);
  if (
    users.length === 0 ||
    users.length > 500 ||
    eventId.length > (isBatch ? 167 : 200) ||
    validUsers.length !== users.length ||
    new Set(validUsers.map((user) => user.userId)).size !== users.length ||
    (body.minutes !== undefined && !Array.isArray(body.minutes)) ||
    rawMinutes.length > 10_000 ||
    validMinutes.length !== rawMinutes.length ||
    new Set(validMinutes.map((minute) => minute.minute)).size !== validMinutes.length
  ) {
    return NextResponse.json({ error: "Neplatné chat statistiky." }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const usersResult = await transaction.streamerBotChatMetricEvent.createMany({
        data: validUsers.map((user) => ({
          source_event_id: isBatch ? `${eventId}:${user.userId}` : eventId,
          platform,
          provider_user_id: user.userId,
          display_name: user.displayName.trim(),
          profanity_count: user.profanityCount,
          message_count: user.messageCount,
          word_count: user.wordCount ?? 0,
          emote_count: user.emoteCount ?? 0,
          mention_count: user.mentionCount ?? 0,
          reply_count: user.replyCount ?? 0,
          command_count: user.commandCount ?? 0,
          link_count: user.linkCount ?? 0,
          question_count: user.questionCount ?? 0,
          caps_count: user.capsCount ?? 0,
          is_subscriber: user.isSubscriber ?? false,
          is_vip: user.isVip ?? false,
          is_moderator: user.isModerator ?? false,
        })),
        skipDuplicates: true,
      });
      const minutesResult =
        validMinutes.length === 0
          ? { count: 0 }
          : await transaction.streamerBotChatMetricMinute.createMany({
              data: validMinutes.map((minute) => ({
                batch_event_id: eventId,
                platform,
                minute: new Date(minute.minute),
                messages: minute.messages,
              })),
              skipDuplicates: true,
            });

      return {
        users: usersResult.count,
        minutes: minutesResult.count,
      };
    });
    return NextResponse.json({
      ok: true,
      duplicate: result.users === 0 && result.minutes === 0,
    });
  } catch (error) {
    console.error("Streamer.bot chat metrics ingest failed:", error);
    return NextResponse.json(
      { error: "Chat statistiky se nepodařilo uložit." },
      { status: 500 },
    );
  }
}
