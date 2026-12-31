import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  NewsChannel,
  TextChannel,
} from "discord.js";
import {
  getRequiredEnv,
  appInternalUrl,
  streamAnnouncementChannelId,
} from "../../config";
import { client } from "../client";

const POLL_INTERVAL_MS = 60_000;

type TwitchStream = {
  isLive: boolean;
  title: string;
  startedAt: string | null;
  gameName: string | null;
  broadcasterLogin: string;
};

let lastAnnouncedStreamId: string | null = null;
let pollInProgress = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function getLiveStream(
  appUrl: string,
  token: string,
): Promise<TwitchStream> {
  const url = new URL("/api/integrations/streamerbot/twitch/live", appUrl);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const errorMessage =
      isRecord(body) && typeof body.error === "string"
        ? body.error
        : `Next app returned HTTP ${response.status}.`;
    throw new Error(errorMessage);
  }
  if (
    !isRecord(body) ||
    typeof body.isLive !== "boolean" ||
    (body.title !== null && typeof body.title !== "string") ||
    (body.startedAt !== null && typeof body.startedAt !== "string") ||
    (body.gameName !== null && typeof body.gameName !== "string") ||
    typeof body.broadcasterLogin !== "string"
  ) {
    throw new Error("Next app returned an invalid Twitch status response.");
  }
  return {
    isLive: body.isLive,
    title: body.title ?? "",
    startedAt: body.startedAt,
    gameName: body.gameName,
    broadcasterLogin: body.broadcasterLogin,
  };
}

async function announceStream(stream: TwitchStream): Promise<void> {
  if (!streamAnnouncementChannelId) return;

  const channel = await client.channels.fetch(streamAnnouncementChannelId);
  if (!(channel instanceof TextChannel || channel instanceof NewsChannel)) {
    throw new Error(
      `Discord stream-announcement channel ${streamAnnouncementChannelId} is not a message channel.`,
    );
  }

  const twitchUrl = `https://www.twitch.tv/${encodeURIComponent(stream.broadcasterLogin)}`;
  const description = [
    stream.gameName ? `🎮 **${stream.gameName}**` : null,
    "Už jsem na Twitchi — stav se na stream, pozdrav v chatu a pojďme si to užít! 💜",
  ]
    .filter((line): line is string => line !== null)
    .join("\n\n");
  const embed = new EmbedBuilder()
    .setColor(0x9146ff)
    .setAuthor({ name: "🔴 N4JTIK JE PRÁVĚ NAŽIVO" })
    .setTitle(stream.title || "Stream právě začal")
    .setURL(twitchUrl)
    .setDescription(description)
    .setFooter({ text: "N4JTIK · Twitch live" })
    .setTimestamp(stream.startedAt ? new Date(stream.startedAt) : new Date());

  const watchButton = new ButtonBuilder()
    .setLabel("Sledovat na Twitchi")
    .setStyle(ButtonStyle.Link)
    .setURL(twitchUrl);
  const actions = new ActionRowBuilder<ButtonBuilder>().addComponents(watchButton);

  await channel.send({
    embeds: [embed],
    components: [actions],
    allowedMentions: { parse: [] },
  });
  console.log(`Twitch live stream announcement sent for ${stream.broadcasterLogin}.`);
}

async function pollStream(
  appUrl: string,
  token: string,
): Promise<void> {
  if (pollInProgress) return;
  pollInProgress = true;
  try {
    const stream = await getLiveStream(appUrl, token);
    if (!stream.isLive) {
      lastAnnouncedStreamId = null;
      return;
    }
    if (!stream.startedAt) {
      throw new Error("Next app did not return the stream start time.");
    }
    if (stream.startedAt === lastAnnouncedStreamId) return;

    await announceStream(stream);
    lastAnnouncedStreamId = stream.startedAt;
  } finally {
    pollInProgress = false;
  }
}

export async function startTwitchStreamAnnouncements(): Promise<void> {
  if (!streamAnnouncementChannelId) {
    console.log(
      "Twitch stream announcements are disabled; set DISCORD_STREAM_ANNOUNCEMENT_CHANNEL_ID.",
    );
    return;
  }

  const token = getRequiredEnv("STREAMERBOT_INGEST_TOKEN");
  const appUrl = new URL(appInternalUrl).toString();
  const poll = () => {
    void pollStream(appUrl, token).catch((error: unknown) => {
      console.error("Could not read Twitch stream status from the Next app:", error);
    });
  };

  poll();
  setInterval(poll, POLL_INTERVAL_MS);
  console.log(
    `Twitch stream announcements enabled via ${appUrl}.`,
  );
}
