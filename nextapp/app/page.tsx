import { getCurrentAccount } from "@/lib/auth/session";
import AppHeader from "@/app/AppHeader";
import RankingSwitcher from "@/app/RankingSwitcher";
import { getPointRanking } from "@/lib/points";
import { prisma } from "@/lib/prisma";

const setupItems = [
  { category: "CPU", detail: "Ryzen 5 7600" },
  { category: "GPU", detail: "RX 6700 XT" },
  { category: "RAM", detail: "Kingston Fury · 32 GB DDR5 · 6000 MHz" },
  { category: "Motherboard", detail: "Gigabyte B650M K" },
  { category: "Microphone", detail: "AT2020" },
  { category: "Headphones", detail: "Logitech G Pro Wireless" },
  { category: "Mouse", detail: "PRO X Wireless" },
  { category: "Keyboard", detail: "HP z Kauflandu" },
  { category: "Camera", detail: "Canon EOS R8" },
  { category: "Lens", detail: "Tamron 15–30 mm f/2.8 G1" },
  { category: "Monitors", detail: "AOC 24G2U · 144 Hz / Acer G237HL" },
  { category: "Heart-rate sensor", detail: "Magene H303" },
];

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
  const [account, rankings, streamEvents] = await Promise.all([
    getCurrentAccount(),
    Promise.all([
      getPointRanking("overall", 10),
      getPointRanking("twitch", 10),
      getPointRanking("discord", 10),
    ]),
    prisma.streamEvent.findMany({
      where: { starts_at: { gte: new Date() } },
      orderBy: { starts_at: "asc" },
      take: 5,
    }),
  ]);

  const twitchLogin = process.env.TWITCH_BROADCASTER_LOGIN?.trim() || "n4jtik";
  const twitchUrl = `https://www.twitch.tv/${encodeURIComponent(twitchLogin)}`;
  const discordUrl =
    safeExternalUrl(process.env.NEXT_PUBLIC_DISCORD_URL) ??
    "https://discord.gg/HXQXs6KGvz";
  return (
    <main className="app-page home-page relative min-h-screen text-white">
      <div
        className="ambient-hero-backdrop home-hero-backdrop home-page-backdrop"
        aria-hidden="true"
      >
        <span className="home-hero-backdrop-track home-hero-backdrop-track--outer" />
        <span className="home-hero-backdrop-track home-hero-backdrop-track--inner" />
        <span className="home-hero-backdrop-track home-hero-backdrop-track--deep" />
      </div>

      <div className="home-page-content">
        <AppHeader account={account} section="home" overlay />

        <section className="ambient-hero home-hero">
          <div className="home-hero-content relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
            <div className="home-hero-copy">
              <h1 className="text-[clamp(5rem,12vw,9rem)] font-black leading-[0.78] tracking-[-0.09em] text-white">
                N4JTIK
              </h1>
              <h2 className="mt-6 text-xl font-medium tracking-tight text-zinc-200 sm:text-2xl">
                Fajnová komunita a vlastne všecko okolo teho
              </h2>

              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href={twitchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-12 items-center justify-center rounded-lg bg-sky-500 px-6 font-bold text-slate-950 transition hover:bg-sky-400"
                >
                  Twitch
                </a>
                <a
                  href={discordUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] px-6 font-semibold text-zinc-100 backdrop-blur transition hover:border-sky-200/50 hover:bg-white/[0.08]"
                >
                  Discord
                </a>
              </div>
            </div>
            <div className="home-hero-portrait-stage">
              <div className="home-hero-portrait-frame">
                <div
                  className="home-hero-portrait"
                  role="img"
                  aria-label="Profilová fotka"
                  style={{ backgroundImage: 'url("/img/me.webp")' }}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
          <div className="home-feature-card flex flex-col gap-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:py-8">
            <div className="max-w-2xl">
              <p className="home-feature-badge">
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
              className="home-feature-link inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-lg px-4 text-sm font-semibold transition-colors sm:self-center"
            >
              See the details
              <span aria-hidden="true">→</span>
            </a>
          </div>
        </section>

        <section
          aria-labelledby="setup-heading"
          className="home-setup-section mx-auto max-w-6xl px-4 py-10 sm:px-6"
        >
          <h2
            id="setup-heading"
            className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Můj setup
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {setupItems.map((item) => (
              <article
                key={item.category}
                className="home-setup-item min-w-0 py-3"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
                  {item.category}
                </p>
                <p className="mt-2 text-lg font-medium text-zinc-100">
                  {item.detail}
                </p>
              </article>
            ))}
          </div>
          <div
            className="mx-auto mt-10 h-px w-full max-w-6xl bg-gradient-to-r from-transparent via-sky-200/25 to-transparent"
            aria-hidden="true"
          />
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

          <section className="p-5">
            <p className="text-sm font-semibold uppercase tracking-widest text-sky-300">
              Schedule
            </p>
            <h2 className="mt-2 text-xl font-bold">Upcoming streams</h2>
            <ol className="mt-4 space-y-1">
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
        </div>

        <footer className="px-4 py-6 text-center text-xs text-zinc-500">
          Twitch Najticky a Discord Najticky tady aplikuješ, nic víc.
        </footer>
      </div>
    </main>
  );
}
