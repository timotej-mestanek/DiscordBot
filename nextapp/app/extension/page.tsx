import type { Metadata } from "next";
import AppHeader from "@/app/AppHeader";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Ako nainštalovať extension | N4JT",
  description: "Návod na inštaláciu N4JT extension.",
};

const extensionUrl =
  "https://github.com/timotej-mestanek/najtapp_extension/releases/latest/download/twitch-mod.user.js";
const tampermonkeyUrl = "https://www.tampermonkey.net/";

const installationSteps = [
  {
    title: "Nainštaluj Tampermonkey",
    description: "Pridaj si správcu userscriptov do svojho prehliadača.",
    link: { href: tampermonkeyUrl, label: "Stiahnuť Tampermonkey ↗" },
  },
  {
    title: "Otvoriť extension",
    description: "Kliknutím na tlačidlo otvoríš inštalačný skript v Tampermonkey.",
  },
  {
    title: "Potvrdiť inštaláciu",
    description: "V Tampermonkey potvrď pridanie skriptu do prehliadača.",
  },
  {
    title: "Obnoviť Twitch",
    description: "Otvor alebo obnov Twitch a overlay sa načíta automaticky.",
  },
];

export default async function ExtensionPage() {
  const account = await getCurrentAccount();

  return (
    <main className="app-page min-h-screen text-white">
      <AppHeader account={account} overlay />

      <section className="ambient-hero extension-hero">
        <div className="extension-hero-content relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-bold uppercase tracking-[0.2em] text-sky-300">
                N4JT extension
              </p>
              <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-200">
                Beta
              </span>
            </div>
            <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Twitch, trochu víc{" "}
              <span className="text-sky-300">po našem.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-zinc-300 sm:text-lg">
              Rozšíření přidá do Twitchu vlastní overlay s hrami a dalšími
              komunitními funkcemi. Instalace zabere jen pár minut.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href={extensionUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-sky-500 px-6 font-bold text-slate-950 shadow-lg shadow-sky-950/30 transition hover:bg-sky-400"
              >
                Nainštalovať extension
                <span aria-hidden="true">↗</span>
              </a>
              <a
                href="#extension-installation"
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] px-5 font-semibold text-zinc-100 backdrop-blur transition hover:border-sky-200/50 hover:bg-white/[0.08]"
              >
                Zobraziť postup
              </a>
            </div>
            <p className="mt-4 text-xs text-zinc-500">
              Vyžaduje Tampermonkey · funguje v prehliadači na Twitchi
            </p>
          </div>

          <div
            className="extension-hero-visual relative mx-auto grid aspect-square w-full max-w-sm place-items-center sm:max-w-md"
            aria-hidden="true"
          >
            <span className="extension-hero-ring extension-hero-ring--outer" />
            <span className="extension-hero-ring extension-hero-ring--inner" />
            <div className="relative z-10 grid h-36 w-36 place-items-center rounded-[2rem] border border-sky-200/30 bg-slate-950/80 shadow-[0_0_70px_rgb(14_165_233/0.22)] backdrop-blur sm:h-44 sm:w-44">
              <svg
                viewBox="0 0 64 64"
                fill="none"
                className="h-20 w-20 text-sky-300 sm:h-24 sm:w-24"
              >
                <path
                  d="M16 12h32v31H31L20 53v-10h-4V12Z"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <path
                  d="M25 22v11m14-11v11"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d="m27 39 5 4 5-4"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="absolute bottom-[18%] right-[4%] rounded-full border border-sky-300/20 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-sky-100 shadow-xl backdrop-blur">
              Browser extension
            </span>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:px-6 sm:py-16">
        <section
          id="extension-installation"
          aria-labelledby="extension-installation-heading"
          className="scroll-mt-24"
        >
          <div className="mb-6 max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-sky-300">
              Začni tady
            </p>
            <h2
              id="extension-installation-heading"
              className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
            >
              Inštalácia v štyroch krokoch
            </h2>
            <p className="mt-2 text-sm leading-6 text-zinc-400 sm:text-base">
              Najprv potrebuješ správcu userscriptov. Potom už len potvrď
              extension a obnov stránku.
            </p>
          </div>

          <ol className="grid gap-3 sm:grid-cols-2">
            {installationSteps.map((step, index) => (
              <li
                key={step.title}
                className="flex gap-4 rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900/90 to-slate-950/80 p-5 shadow-lg shadow-black/10 transition hover:border-sky-300/25 sm:p-6"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-sm font-black text-sky-200">
                  0{index + 1}
                </span>
                <div>
                  <h3 className="font-semibold text-white">{step.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-zinc-400">
                    {step.description}
                  </p>
                  {"link" in step && step.link && (
                    <a
                      href={step.link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex text-sm font-semibold text-sky-300 underline decoration-sky-300/30 underline-offset-4 transition hover:text-sky-200"
                    >
                      {step.link.label}
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ol>

          <a
            href={extensionUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-sky-500 px-6 font-bold text-slate-950 transition hover:bg-sky-400"
          >
            Nainštalovať extension
            <span aria-hidden="true">↗</span>
          </a>
        </section>

        <section
          aria-labelledby="extension-purpose"
          className="grid gap-4 md:grid-cols-2"
        >
          <article className="rounded-2xl border border-sky-400/20 bg-gradient-to-br from-sky-950/55 via-zinc-900/80 to-zinc-950/80 p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-300">
              Čo získáš
            </p>
            <h2
              id="extension-purpose"
              className="mt-3 text-xl font-bold text-white sm:text-2xl"
            >
              Komunitné funkcie priamo na Twitchi
            </h2>
            <p className="mt-3 text-sm leading-6 text-zinc-300">
              Extension pridáva vlastný overlay s hrami a ďalšími funkciami.
              Po inštalácii sa načíta automaticky pri otvorení stránky Twitchu.
            </p>
          </article>

          <article className="rounded-2xl border border-white/10 bg-zinc-900/55 p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-zinc-400">
              Pred inštaláciou
            </p>
            <h2 className="mt-3 text-xl font-bold text-white sm:text-2xl">
              Čo budeš potrebovať
            </h2>
            <ul className="mt-4 space-y-3 text-sm text-zinc-300">
              <li className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
                Počítačový prehliadač s podporou Tampermonkey
              </li>
              <li className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
                Nainštalovaný{" "}
                <a
                  href={tampermonkeyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-sky-300 underline decoration-sky-300/30 underline-offset-4 hover:text-sky-200"
                >
                  Tampermonkey
                </a>
              </li>
              <li className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
                Twitch otvorený v tom istom prehliadači
              </li>
            </ul>
          </article>
        </section>
      </div>
    </main>
  );
}
