import { EmbedBuilder, NewsChannel, TextChannel } from "discord.js";
import {
  getRequiredEnv,
  streamAnnouncementChannelId,
  twitchBroadcasterLogin,
} from "../../config";
import { client } from "../client";

const POLL_INTERVAL_MS = 60_000;
const TWITCH_API_BASE = "https://api.twitch.tv/helix";

type TwitchAppToken = {
  value: string;
  expiresAt: number;
};

type TwitchStream = {
  id: string;
  user_name: string;
  user_login: string;
  title: string;
  game_name: string;
  started_at: string;
};

let appToken: TwitchAppToken | null = null;
let lastAnnouncedStreamId: string | null = null;
let pollInProgress = false;

async function getAppToken(
  clientId: string,
  clientSecret: string,
): Promise<string> {
  if (appToken && appToken.expiresAt > Date.now() + 60_000) {
    return appToken.value;
  }

  const response = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
    }),
  });
  const body: unknown = await response.json();
  if (
    !response.ok ||
    typeof body !== "object" ||
    body === null ||
    !("access_token" in body) ||
    typeof body.access_token !== "string" ||
    !("expires_in" in body) ||
    typeof body.expires_in !== "number"
  ) {
    throw new Error(`Twitch app-token request failed (${response.status}).`);
  }

  appToken = {
    value: body.access_token,
    expiresAt: Date.now() + body.expires_in * 1000,
  };
  return appToken.value;
}

async function getLiveStream(
  clientId: string,
  clientSecret: string,
): Promise<TwitchStream | null> {
  const token = await getAppToken(clientId, clientSecret);
  const url = new URL(`${TWITCH_API_BASE}/streams`);
  url.searchParams.set("user_login", twitchBroadcasterLogin);

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Client-Id": clientId,
    },
  });
  if (response.status === 401) {
    appToken = null;
    throw new Error("Twitch rejected the app token while checking stream status.");
  }
  if (!response.ok) {
    throw new Error(`Twitch stream-status request failed (${response.status}).`);
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("data" in body) ||
    !Array.isArray(body.data)
  ) {
    throw new Error("Twitch returned an invalid stream-status response.");
  }

  const stream: unknown = body.data[0];
  if (stream === undefined) return null;
  if (
    typeof stream !== "object" ||
    stream === null ||
    !("id" in stream) ||
    typeof stream.id !== "string" ||
    !("user_name" in stream) ||
    typeof stream.user_name !== "string" ||
    !("user_login" in stream) ||
    typeof stream.user_login !== "string" ||
    !("title" in stream) ||
    typeof stream.title !== "string" ||
    !("game_name" in stream) ||
    typeof stream.game_name !== "string" ||
    !("started_at" in stream) ||
    typeof stream.started_at !== "string" ||
    !Number.isFinite(Date.parse(stream.started_at))
  ) {
    throw new Error("Twitch returned an invalid live-stream record.");
  }
  return {
    id: stream.id,
    user_name: stream.user_name,
    user_login: stream.user_login,
    title: stream.title,
    game_name: stream.game_name,
    started_at: stream.started_at,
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

  const description = [
    stream.game_name ? `**Hra:** ${stream.game_name}` : null,
    stream.title ? `**Názov:** ${stream.title}` : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  const embed = new EmbedBuilder()
    .setColor(0x9146ff)
    .setTitle(`${stream.user_name} je naživo na Twitchi!`)
    .setURL(`https://www.twitch.tv/${encodeURIComponent(stream.user_login)}`)
    .setDescription(description || "Stream práve začal.")
    .setTimestamp(new Date(stream.started_at));

  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  console.log(`Twitch live stream announcement sent for ${stream.user_login}.`);
}

async function pollStream(
  clientId: string,
  clientSecret: string,
): Promise<void> {
  if (pollInProgress) return;
  pollInProgress = true;
  try {
    const stream = await getLiveStream(clientId, clientSecret);
    if (!stream) {
      lastAnnouncedStreamId = null;
      return;
    }
    if (stream.id === lastAnnouncedStreamId) return;

    await announceStream(stream);
    lastAnnouncedStreamId = stream.id;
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

  const clientId = getRequiredEnv("TWITCH_CLIENT_ID");
  const clientSecret = getRequiredEnv("TWITCH_CLIENT_SECRET");
  const poll = () => {
    void pollStream(clientId, clientSecret).catch((error: unknown) => {
      console.error("Could not check or announce Twitch stream status:", error);
    });
  };

  poll();
  setInterval(poll, POLL_INTERVAL_MS);
  console.log(
    `Twitch stream announcements enabled for ${twitchBroadcasterLogin}.`,
  );
}
