export type StreamerBotSimpleDataEvent = {
  type: "simple-data";
  eventId: string;
  nickname: string;
  time: string | number;
};

declare global {
  var __streamerBotSimpleDataPublish:
    | ((event: StreamerBotSimpleDataEvent) => Promise<boolean>)
    | undefined;
}

export function publishStreamerBotSimpleData(
  event: StreamerBotSimpleDataEvent,
): Promise<boolean> {
  if (!globalThis.__streamerBotSimpleDataPublish) {
    throw new Error("Streamer.bot WebSocket server is unavailable.");
  }
  return globalThis.__streamerBotSimpleDataPublish(event);
}
