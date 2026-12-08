import type { Metadata } from "next";
import AppHeader from "@/app/AppHeader";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "N4JT Drops Helper | Twitch userscript",
  description:
    "A Twitch userscript for Drops and cases, with a clearer overview and simpler controls.",
};

const extensionHighlights = [
  {
    number: "01",
    title: "Twitch Drops",
    description: "See active Drops and their progress at a glance.",
  },
  {
    number: "02",
    title: "Cases",
    description: "Keep case-related rewards and information easy to find.",
  },
  {
    number: "03",
    title: "Simple controls",
    description: "A cleaner layout with the controls close at hand.",
  },
];

export default async function ExtensionPage() {
  const account = await getCurrentAccount();

  return (
    <main className="app-page relative min-h-screen bg-zinc-950 text-white">
      <AppHeader account={account} overlay />

      <section className="ambient-hero extension-hero">
        <div className="ambient-hero-backdrop" aria-hidden="true">
          <span className="ambient-hero-orb ambient-hero-orb--one" />
          <span className="ambient-hero-orb ambient-hero-orb--two" />
          <span className="ambient-hero-orb ambient-hero-orb--three" />
          <span className="ambient-hero-wordmark">DROPS</span>
          <span className="ambient-hero-star ambient-hero-star--one" />
          <span className="ambient-hero-star ambient-hero-star--two" />
          <span className="ambient-hero-star ambient-hero-star--three" />
          <span className="ambient-hero-star ambient-hero-star--four" />
        </div>
        <div className="extension-hero-content relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(20rem,0.95fr)] lg:gap-16">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-sky-300">
              N4JT · Twitch Drops helper
            </p>
            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
              Drops and cases.
              <span className="block text-sky-200">Easy to keep track of.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-zinc-300 sm:text-lg sm:leading-8">
              A small N4JT userscript for Twitch: a clearer overview of Drops,
              cases, and rewards, with straightforward controls.
            </p>
            <a
              href="#installation"
              className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-sky-500 px-5 font-bold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
            >
              Ako nainštalovať
              <span aria-hidden="true">↓</span>
            </a>
          </div>

          <figure className="extension-hero-visual relative mx-auto grid aspect-[4/3] w-full max-w-xl place-items-center overflow-hidden rounded-3xl border border-sky-200/15 bg-slate-950/45 p-6 shadow-2xl shadow-sky-950/30 backdrop-blur sm:p-8">
            <div className="extension-hero-ring extension-hero-ring--outer" />
            <div className="extension-hero-ring extension-hero-ring--inner" />
            <div className="relative z-10 w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-950/75 p-5 shadow-xl sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-200">
                  N4JT Drops
                </p>
                <span className="rounded-full border border-sky-300/20 bg-sky-400/10 px-2.5 py-1 text-[10px] font-semibold text-sky-200">
                  CONCEPT
                </span>
              </div>
              <div className="mt-6 space-y-3">
                {["Drops", "Cases", "Rewards"].map((item, index) => (
                  <div
                    key={item}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] p-3"
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-sky-400/10 text-xs font-bold text-sky-200">
                      0{index + 1}
                    </span>
                    <span className="text-sm font-medium text-zinc-200">
                      {item}
                    </span>
                    <span className="ml-auto h-1.5 w-12 rounded-full bg-sky-300/35" />
                  </div>
                ))}
              </div>
            </div>
            <figcaption className="absolute inset-x-0 bottom-5 z-10 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Promotional preview coming soon
            </figcaption>
          </figure>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 sm:py-16">
        <section aria-labelledby="extension-highlights">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
              What it does
            </p>
            <h2
              id="extension-highlights"
              className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Drops, cases, and rewards.
            </h2>
          </div>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {extensionHighlights.map((highlight) => (
              <article
                key={highlight.number}
                className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6"
              >
                <p className="text-sm font-semibold text-sky-300">
                  {highlight.number}
                </p>
                <h3 className="mt-5 text-lg font-semibold">
                  {highlight.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-400">
                  {highlight.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="installation"
          className="space-y-7"
          aria-labelledby="extension-installation"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
              Začíname
            </p>
            <h2
              id="extension-installation"
              className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Návod na inštaláciu
            </h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-zinc-400">
              Najprv si nainštaluj Tampermonkey. Potom budeš môcť pridať N4JT
              skript, keď bude k dispozícii.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <article className="rounded-2xl border border-sky-300/20 bg-zinc-900/70 p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
                Ešte ho nemáš?
              </p>
              <h3 className="mt-3 text-xl font-semibold">
                Nainštaluj Tampermonkey
              </h3>
              <p className="mt-3 text-sm leading-6 text-zinc-400">
                Otvor oficiálnu stránku Tampermonkey, vyber svoj prehliadač a
                klikni na tlačidlo na inštaláciu rozšírenia. Inštaláciu potvrď
                v obchode s rozšíreniami prehliadača.
              </p>
              <a
                href="https://www.tampermonkey.net/"
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-sky-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-sky-400"
              >
                Stiahnuť Tampermonkey
                <span className="ml-2" aria-hidden="true">↗</span>
              </a>
            </article>

            <article className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
                Tampermonkey už máš?
              </p>
              <h3 className="mt-3 text-xl font-semibold">
                Ako pridať N4JT skript
              </h3>
              <p className="mt-3 text-sm leading-6 text-zinc-400">
                Klikni na tlačidlo a v Tampermonkey potvrď inštaláciu skriptu.
                Ak sa súbor stiahne, otvor ho v prehliadači a potom inštaláciu
                potvrď.
              </p>
              <a
                href="https://github.com/timotej-mestanek/najtapp_extension/releases/latest/download/twitch-mod.user.js"
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg border border-sky-300/30 bg-sky-400/10 px-4 text-sm font-semibold text-sky-200 transition-colors hover:border-sky-300/50 hover:bg-sky-400/15"
              >
                Nainštalovať N4JT skript
                <span className="ml-2" aria-hidden="true">↗</span>
              </a>
            </article>
          </div>
        </section>
      </div>
    </main>
  );
}
