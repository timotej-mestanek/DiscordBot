"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import NowPlayingCard from "@/app/NowPlayingCard";
import type { SpotifyPlayback } from "@/lib/services/spotifyService";

const StreamStatusContext = createContext<boolean | null>(null);

export function StreamStatusProvider({
  initialStatus,
  children,
}: {
  initialStatus: boolean | null;
  children: ReactNode;
}) {
  const [isLive, setIsLive] = useState(initialStatus);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/twitch/live", { cache: "no-store" });
        if (!response.ok) throw new Error(`Twitch status request failed: ${response.status}`);
        const result: { isLive: boolean } = await response.json();
        if (active) setIsLive(result.isLive);
      } catch (error) {
        console.error("Could not refresh Twitch live status:", error);
        if (active) setIsLive(null);
      }
    };
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <StreamStatusContext.Provider value={isLive}>
      {children}
    </StreamStatusContext.Provider>
  );
}

export function StreamLiveBadge() {
  const isLive = useContext(StreamStatusContext);
  const statusLabel =
    isLive === true
      ? "Live now"
      : isLive === false
        ? "Offline"
        : "Status unavailable";
  const statusColor =
    isLive === true
      ? "border-emerald-500/30 bg-emerald-950/50 text-emerald-300"
      : isLive === false
        ? "border-zinc-700 bg-zinc-950/50 text-zinc-300"
        : "border-amber-500/30 bg-amber-950/30 text-amber-200";

  return (
    <p
      className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${statusColor}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          isLive === true
            ? "animate-pulse bg-emerald-400"
            : isLive === false
              ? "bg-zinc-500"
              : "bg-amber-300"
        }`}
      />
      {statusLabel}
    </p>
  );
}

export function StreamSpotifyCard({
  initialPlayback,
  isAdmin,
  spotifyConnected,
}: {
  initialPlayback: SpotifyPlayback | null;
  isAdmin: boolean;
  spotifyConnected: boolean;
}) {
  return (
    <NowPlayingCard
      initialPlayback={initialPlayback}
      isAdmin={isAdmin}
      spotifyConnected={spotifyConnected}
    />
  );
}
