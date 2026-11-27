"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import type { OpenCrateResult } from "@/lib/black-market/actions";

type SuccessfulOpen = Exclude<OpenCrateResult, { type: "error" }>;

export default function FlipRewardCard({
  result,
  revealed,
  onReveal,
  children,
}: {
  result: SuccessfulOpen;
  revealed: boolean;
  onReveal: () => void;
  children?: ReactNode;
}) {
  const imageUrl =
    result.type === "item" || result.type === "duplicate"
      ? result.imageUrl
      : null;
  const title =
    result.type === "item" || result.type === "duplicate"
      ? result.itemName
      : result.type === "eggs"
        ? "Golden Eggs"
        : "No reward";
  const status =
    result.type === "item"
      ? "Added to inventory!"
      : result.type === "duplicate"
        ? `Already owned · +${result.goldenEggsGained} Golden Eggs`
        : result.type === "eggs"
          ? `+${result.goldenEggsGained} Golden Eggs added`
          : "No reward this time.";
  const expiryLabel =
    result.type !== "item" || result.expiry === "permanent"
      ? null
      : result.expiry === "seven_days"
        ? "Granted for 7 days"
        : result.expiry === "thirty_days"
          ? "Granted for 30 days"
          : "Granted until the event ends";
  const expiryDate =
    result.type === "item" && result.expiresAt
      ? new Date(result.expiresAt).toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : null;

  return (
    <div className="mx-auto w-full max-w-xs text-center">
      <div className="[perspective:1200px]">
        <button
          type="button"
          disabled={revealed}
          aria-label={revealed ? `Revealed reward: ${title}` : "Click to reveal your reward"}
          aria-expanded={revealed}
          onClick={onReveal}
          className="block aspect-[3/4] w-full rounded-2xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-300 disabled:cursor-default"
        >
          <span
            className="relative block h-full w-full transition-transform duration-700 ease-in-out motion-reduce:transition-none"
            style={{
              transformStyle: "preserve-3d",
              transform: revealed ? "rotateY(180deg)" : "rotateY(0deg)",
            }}
          >
            <span
              className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-violet-400/70 bg-gradient-to-br from-violet-950 via-zinc-950 to-indigo-950 p-5 shadow-2xl shadow-violet-500/20"
              style={{ backfaceVisibility: "hidden" }}
            >
              <span className="absolute inset-2 rounded-xl border border-violet-300/25" />
              <span className="text-7xl font-light text-violet-200" aria-hidden="true">◇</span>
              <span className="mt-5 text-xs font-bold uppercase tracking-[0.3em] text-violet-200">
                Black Market
              </span>
              <span className="mt-3 text-sm font-semibold text-white">Click to reveal</span>
            </span>
            <span
              className="absolute inset-0 overflow-hidden rounded-2xl border border-violet-400/70 bg-zinc-950 shadow-2xl shadow-violet-500/20"
              style={{
                backfaceVisibility: "hidden",
                transform: "rotateY(180deg)",
              }}
            >
              {imageUrl ? (
                <Image
                  src={imageUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 85vw, 320px"
                  className="object-cover"
                />
              ) : (
                <span className="flex h-full items-center justify-center bg-gradient-to-br from-amber-950 to-zinc-950 text-8xl">
                  {result.type === "eggs" ? "🥚" : "◇"}
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent px-4 pb-4 pt-16">
                <span className="block text-xs font-bold uppercase tracking-widest text-violet-200">
                  {result.type === "empty" ? "Crate result" : "You found"}
                </span>
                <span className="mt-1 block text-xl font-black text-white">{title}</span>
              </span>
            </span>
          </span>
        </button>
      </div>
      {revealed ? (
        <div aria-live="polite">
          <h2 className="mt-5 text-2xl font-black text-white">{title}</h2>
          <p className={`mt-1 text-sm font-semibold ${
            result.type === "duplicate"
              ? "text-amber-200"
              : result.type === "empty"
                ? "text-zinc-300"
                : "text-emerald-300"
          }`}>
            {status}
          </p>
          {expiryLabel && (
            <p className="mt-2 text-sm text-violet-200">
              {expiryLabel}{expiryDate ? ` · expires ${expiryDate}` : ""}
            </p>
          )}
          {children}
        </div>
      ) : (
        <p className="mt-4 text-sm font-semibold text-violet-200">
          Click the card to reveal your reward
        </p>
      )}
    </div>
  );
}
