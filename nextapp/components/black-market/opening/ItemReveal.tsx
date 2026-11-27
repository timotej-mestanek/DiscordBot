"use client";

import { useState } from "react";
import type { OpenCrateResult } from "@/lib/black-market/actions";
import FlipRewardCard from "./FlipRewardCard";

export default function ItemReveal({
  result,
  onClose,
}: {
  result: Exclude<OpenCrateResult, { type: "error" }>;
  onClose: () => void;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-zinc-950/45 p-5 backdrop-blur-md">
      <section
        aria-live="polite"
        className="w-full max-w-sm animate-[item-reveal_500ms_cubic-bezier(.16,1,.3,1)_both] rounded-3xl border border-violet-500/50 bg-zinc-950/95 p-5 text-center shadow-2xl shadow-violet-500/20 motion-reduce:animate-none"
      >
        <FlipRewardCard
          result={result}
          revealed={revealed}
          onReveal={() => setRevealed(true)}
        >
          <button
            type="button"
            onClick={onClose}
            className="mt-6 w-full rounded-xl bg-violet-600 px-5 py-3 font-bold text-white hover:bg-violet-500"
          >
            Nice!
          </button>
        </FlipRewardCard>
      </section>
      <style jsx>{`
        @keyframes item-reveal {
          from { opacity: 0; transform: translateY(90px) scale(0.45); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </div>
  );
}
