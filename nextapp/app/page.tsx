import { getCurrentAccount } from "@/lib/auth/session";
import AppHeader from "@/app/AppHeader";
import RankingSwitcher from "@/app/RankingSwitcher";
import {
  StreamLiveBadge,
  StreamSpotifyCard,
  StreamStatusProvider,
} from "@/app/StreamPresence";
import TopClipCard from "@/app/TopClipCard";
import { getPointRanking } from "@/lib/points";
import { getCachedCurrentPlayback } from "@/lib/services/spotifyService";
import { getTopTwitchClip, getTwitchLiveStatus } from "@/lib/services/twitchPublic";
import { prisma } from "@/lib/prisma";

function safeExternalUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export default async function Home() {
  const [account, rankings, topClip, spotifyAccount, streamStatus, streamEvents] = await Promise.all([
    getCurrentAccount(),
    Promise.all([
      getPointRanking("overall", 10),
      getPointRanking("twitch", 10),
      getPointRanking("discord", 10),
    ]),
    getTopTwitchClip().catch((error: unknown) => {
      console.error("Top-clip overlay is unavailable:", error);
      return null;
    }),
    prisma.streamOverlayIntegration.findUnique({
      where: { id: "streamer" },
      select: { spotify_rt: true },
    }),
    getTwitchLiveStatus().catch((error: unknown) => {
      console.error("Twitch live status is unavailable:", error);
      return null;
    }),
    prisma.streamEvent.findMany({
      where: { starts_at: { gte: new Date() } },
      orderBy: { starts_at: "asc" },
      take: 5,
    }),
  ]);

  const playback = await getCachedCurrentPlayback().catch((error: unknown) => {
    console.error("Now-playing overlay is unavailable:", error);
    return null;
  });
  const twitchLogin = process.env.TWITCH_BROADCASTER_LOGIN?.trim() || "n4jtik";
  const twitchUrl = `https://www.twitch.tv/${encodeURIComponent(twitchLogin)}`;
  const discordUrl =
    safeExternalUrl(process.env.NEXT_PUBLIC_DISCORD_URL) ??
    "https://discord.gg/HXQXs6KGvz";
  const instagramUrl = safeExternalUrl(process.env.NEXT_PUBLIC_INSTAGRAM_URL);
  const contactUrl = discordUrl ?? instagramUrl ?? twitchUrl;
  const contactLabel = discordUrl
    ? "Join the Discord"
    : instagramUrl
      ? "Find me on Instagram"
      : "Say hello on Twitch";
  return (
    <main className="app-page relative min-h-screen bg-zinc-950 text-white">
      <AppHeader account={account} overlay />

      <StreamStatusProvider initialStatus={streamStatus?.isLive ?? null}>
        <section className="ambient-hero home-hero">
          <div className="ambient-hero-backdrop" aria-hidden="true">
            <span className="ambient-hero-orb ambient-hero-orb--one" />
            <span className="ambient-hero-orb ambient-hero-orb--two" />
            <span className="ambient-hero-orb ambient-hero-orb--three" />
            <span className="ambient-hero-wordmark">N4JT</span>
            <span className="ambient-hero-star ambient-hero-star--one" />
            <span className="ambient-hero-star ambient-hero-star--two" />
            <span className="ambient-hero-star ambient-hero-star--three" />
            <span className="ambient-hero-star ambient-hero-star--four" />
          </div>

          <div className="home-hero-content relative z-10 mx-auto flex max-w-6xl flex-col items-center justify-center px-4 text-center sm:px-6">
            <div className="inline-flex items-center gap-3 rounded-full border border-white/10 bg-zinc-950/45 px-4 py-2 backdrop-blur">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-sky-200">
                N4JT · live stream & community
              </span>
              <span className="h-4 w-px bg-white/15" aria-hidden="true" />
              <StreamLiveBadge />
            </div>

            <h1 className="mt-10 text-[clamp(5rem,16vw,11rem)] font-black leading-[0.78] tracking-[-0.09em] text-white">
              N4JT<span className="text-sky-300">.</span>
            </h1>
            <h2 className="mt-8 max-w-3xl text-2xl font-semibold leading-tight tracking-tight text-zinc-100 sm:text-4xl lg:text-5xl">
              The N4JT stream,
              <span className="block text-sky-200">and everything around it.</span>
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-zinc-400 sm:text-lg">
              Live status, clips, upcoming streams, and community rankings —
              all here.
            </p>

            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <a
                href={twitchUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-sky-500 px-6 font-bold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
              >
                Watch on Twitch
                <span aria-hidden="true">↗</span>
              </a>
              <a
                href={contactUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] px-6 font-semibold text-zinc-100 backdrop-blur transition hover:border-sky-200/50 hover:bg-white/[0.08]"
              >
                {contactLabel}
              </a>
            </div>

            {(discordUrl || instagramUrl) && (
              <div className="mt-6 flex flex-wrap justify-center gap-5 text-sm text-zinc-400">
                {discordUrl && (
                  <a
                    className="transition-colors hover:text-sky-200"
                    href={discordUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Discord
                  </a>
                )}
                {instagramUrl && (
                  <a
                    className="transition-colors hover:text-sky-200"
                    href={instagramUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Instagram
                  </a>
                )}
              </div>
            )}

            <div className="mt-16 grid w-full max-w-3xl grid-cols-3 border-y border-white/10">
              <a
                href={twitchUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2 py-4 text-left transition-colors hover:bg-white/[0.03] sm:px-5"
              >
                <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  01 · Watch
                </span>
                <span className="mt-1 block text-sm font-semibold text-zinc-200 sm:text-base">
                  Live stream
                </span>
              </a>
              <a
                href={contactUrl}
                target="_blank"
                rel="noreferrer"
                className="border-x border-white/10 px-2 py-4 text-left transition-colors hover:bg-white/[0.03] sm:px-5"
              >
                <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  02 · Join
                </span>
                <span className="mt-1 block text-sm font-semibold text-zinc-200 sm:text-base">
                  Community
                </span>
              </a>
              <a
                href="#rankings"
                className="px-2 py-4 text-left transition-colors hover:bg-white/[0.03] sm:px-5"
              >
                <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  03 · Explore
                </span>
                <span className="mt-1 block text-sm font-semibold text-zinc-200 sm:text-base">
                  Rankings
                </span>
              </a>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
          <div className="flex flex-col gap-6 rounded-2xl border border-sky-400/20 bg-sky-950/20 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
                New · Twitch userscript
              </p>
              <h2 className="mt-3 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                N4JT Drops helper
              </h2>
              <p className="mt-2 text-sm leading-6 text-zinc-300">
                A Tampermonkey script for Twitch Drops and cases, with a
                clearer overview and simpler controls. Setup guide coming soon.
              </p>
            </div>
            <a
              href="/extension"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-lg border border-sky-300/30 bg-sky-400/10 px-4 text-sm font-semibold text-sky-200 transition-colors hover:border-sky-300/50 hover:bg-sky-400/15 sm:self-center"
            >
              See the details
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>

        <div
          id="rankings"
          className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.3fr_0.7fr]"
        >
          <RankingSwitcher
            rankings={{
              overall: rankings[0],
              twitch: rankings[1],
              discord: rankings[2],
            }}
          />

          <section className="space-y-4">
            <StreamSpotifyCard
              initialPlayback={playback}
              isAdmin={account?.role === "admin"}
              spotifyConnected={Boolean(spotifyAccount?.spotify_rt)}
            />
            <TopClipCard initialClip={topClip} />
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
              <p className="text-sm font-semibold uppercase tracking-widest text-sky-300">
                Schedule
              </p>
              <h2 className="mt-2 text-xl font-bold">Upcoming streams</h2>
              <ol className="mt-4 divide-y divide-zinc-800">
                {streamEvents.map((event) => (
                  <li key={event.id} className="py-3 first:pt-0 last:pb-0">
                    <p className="font-medium">{event.title}</p>
                    <p className="mt-1 text-sm text-zinc-400">
                      {new Date(event.starts_at).toLocaleString("en-GB", {
                        timeZone: "Europe/Prague",
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {event.ends_at &&
                        ` – ${new Date(event.ends_at).toLocaleTimeString("en-GB", {
                          timeZone: "Europe/Prague",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}`}
                    </p>
                  </li>
                ))}
                {streamEvents.length === 0 && (
                  <li className="py-3 text-sm text-zinc-500">
                    No upcoming streams are scheduled.
                  </li>
                )}
              </ol>
            </section>
          </section>
        </div>
      </StreamStatusProvider>

      <footer className="border-t border-zinc-800 px-4 py-6 text-center text-xs text-zinc-500">
        Twitch CustomBody and Discord points are separate currencies. Twitch Channel Points are not processed by this app.
      </footer>
    </main>
  );
}
