"use client";

import { useState, type FormEvent } from "react";

type PrivatePageContent = {
  title: string;
};

export default function PrivatePageLogin() {
  const [content, setContent] = useState<PrivatePageContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);

    try {
      const loginResponse = await fetch("/api/private/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: formData.get("username"),
          password: formData.get("password"),
        }),
      });

      if (!loginResponse.ok) {
        setError(
          loginResponse.status === 401
            ? "Meno alebo heslo nie je správne."
            : "Prihlásenie sa nepodarilo. Skúste to znova neskôr.",
        );
        return;
      }

      const contentResponse = await fetch("/api/private/content", {
        cache: "no-store",
      });
      if (!contentResponse.ok) {
        setError("Nepodarilo sa načítať súkromnú stránku.");
        return;
      }

      const result: unknown = await contentResponse.json();
      if (
        typeof result !== "object" ||
        result === null ||
        !("title" in result) ||
        typeof result.title !== "string"
      ) {
        setError("Server vrátil neplatnú odpoveď.");
        return;
      }

      setContent({ title: result.title });
    } catch {
      setError("Nepodarilo sa spojiť so serverom. Skúste to znova.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      {content ? (
        <h1 className="text-center text-3xl font-semibold">{content.title}</h1>
      ) : (
        <form
          onSubmit={submit}
          className="w-full max-w-sm space-y-5 rounded-xl border border-zinc-800 bg-zinc-900 p-6 shadow-xl"
        >
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold">Súkromná stránka</h1>
            <p className="text-sm text-zinc-400">
              Zadajte meno a heslo pre pokračovanie.
            </p>
          </div>

          <label className="block space-y-2 text-sm">
            <span>Meno</span>
            <input
              name="username"
              type="text"
              autoComplete="off"
              required
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none focus:border-violet-500"
            />
          </label>

          <label className="block space-y-2 text-sm">
            <span>Heslo</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none focus:border-violet-500"
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-violet-600 px-4 py-2 font-medium hover:bg-violet-500 disabled:opacity-60"
          >
            {isSubmitting ? "Overujem..." : "Prihlásiť sa"}
          </button>
        </form>
      )}
    </main>
  );
}
