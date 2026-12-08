import type { Metadata } from "next";
import AppHeader from "@/app/AppHeader";
import { getCurrentAccount } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Ako nainštalovať extension | N4JT",
  description: "Návod na inštaláciu N4JT extension.",
};

const extensionUrl =
  "https://github.com/timotej-mestanek/najtapp_extension/releases/latest/download/twitch-mod.user.js";

export default async function ExtensionPage() {
  const account = await getCurrentAccount();

  return (
    <main className="app-page min-h-screen bg-zinc-950 text-white">
      <AppHeader account={account} overlay />

      <div className="mx-auto max-w-3xl space-y-10 px-4 py-12 sm:px-6 sm:py-16">
        <header>
          <div className="flex items-center gap-3">
            <p className="text-sm font-semibold text-sky-300">N4JT extension</p>
            <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200">
              Beta
            </span>
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Ako nainštalovať extension
          </h1>
        </header>

        <section
          aria-labelledby="extension-installation"
          className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 sm:p-8"
        >
          <h2 id="extension-installation" className="text-xl font-semibold">
            Inštalácia
          </h2>
          <ol className="mt-6 list-decimal space-y-5 pl-5 text-sm leading-6 text-zinc-300">
            <li>
              Nainštaluj si{" "}
              <a
                href="https://www.tampermonkey.net/"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-sky-300 underline underline-offset-4 hover:text-sky-200"
              >
                Tampermonkey
              </a>{" "}
              pre svoj prehliadač.
            </li>
            <li>Klikni na tlačidlo nižšie a otvor extension v Tampermonkey.</li>
            <li>V Tampermonkey potvrď inštaláciu.</li>
            <li>Otvor alebo obnov Twitch; overlay sa načíta na stránke.</li>
          </ol>
          <a
            href={extensionUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-sky-500 px-5 font-bold text-slate-950 transition hover:bg-sky-400"
          >
            Nainštalovať extension
            <span aria-hidden="true">↗</span>
          </a>
        </section>

        <section
          aria-labelledby="extension-purpose"
          className="rounded-2xl border border-white/10 bg-zinc-900/70 p-6 sm:p-8"
        >
          <h2 id="extension-purpose" className="text-xl font-semibold">
            Čo extension robí?
          </h2>
          <p className="mt-3 text-sm leading-6 text-zinc-300">
            Pridáva do Twitchu vlastný overlay s hrami a ďalšími funkciami.
          </p>
        </section>

      </div>
    </main>
  );
}
