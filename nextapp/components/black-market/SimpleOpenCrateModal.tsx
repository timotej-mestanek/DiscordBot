"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { openCrate } from "@/lib/black-market/actions";
import type { OpenCrateResult } from "@/lib/black-market/actions";
import FlipRewardCard from "./opening/FlipRewardCard";
import { errorMessage } from "./error-messages";
import type { BlackMarketCrate } from "./types";

export default function SimpleOpenCrateModal({
  accountId,
  crate,
  onClose,
  onQuantityChange,
  onSuccess,
  onError,
  externalResult,
  externalPending,
}: {
  accountId: string;
  crate: BlackMarketCrate;
  onClose: () => void;
  onQuantityChange: (crateId: string, delta: number, keyDelta?: number) => void;
  onSuccess: (result: Exclude<OpenCrateResult, { type: "error" }>) => void;
  onError: (message: string) => void;
  externalResult?: Exclude<OpenCrateResult, { type: "error" }> | null;
  externalPending?: boolean;
}) {
  const router = useRouter();
  const externallyManaged = externalPending !== undefined;
  const [pending, setPending] = useState(!externallyManaged);
  const [result, setResult] = useState<
    Exclude<OpenCrateResult, { type: "error" }> | null
  >(null);
  const [hasSucceeded, setHasSucceeded] = useState(false);
  const [rewardRevealed, setRewardRevealed] = useState(false);
  const autoOpenStarted = useRef(false);
  const shownResult = externallyManaged ? externalResult ?? null : result;
  const isPending = externallyManaged ? externalPending : pending;

  const handleOpen = useCallback(async (autoOpen = false) => {
    if (
      (isPending && !autoOpen) ||
      crate.quantity < 1 ||
      (crate.requiresKey && crate.keyQuantity < 1)
    ) return;
    setPending(true);
    onError("");
    onQuantityChange(crate.id, -1, crate.requiresKey ? -1 : 0);

    let response: OpenCrateResult;
    try {
      response = await openCrate(accountId, crate.id);
    } catch (error) {
      console.error("Black Market crate opening failed:", error);
      onQuantityChange(crate.id, 1, crate.requiresKey ? 1 : 0);
      onError(errorMessage("INTERNAL_ERROR"));
      setPending(false);
      return;
    }

    setPending(false);
    if (response.type === "error") {
      onQuantityChange(crate.id, 1, crate.requiresKey ? 1 : 0);
      onError(errorMessage(response.code));
      return;
    }

    setResult(response);
    setHasSucceeded(true);
    onSuccess(response);
  }, [
    accountId,
    crate.id,
    crate.keyQuantity,
    crate.quantity,
    crate.requiresKey,
    isPending,
    onError,
    onQuantityChange,
    onSuccess,
  ]);

  useEffect(() => {
    if (externallyManaged || autoOpenStarted.current) return;
    autoOpenStarted.current = true;
    void handleOpen(true);
  }, [externallyManaged, handleOpen]);

  function close() {
    if (hasSucceeded && !externallyManaged) router.refresh();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="open-crate-title"
        className="app-fixed-dialog app-fixed-dialog--large crate-opening-dialog"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-violet-300">
              Black Market
            </p>
            <h2 id="open-crate-title" className="mt-2 text-2xl font-black">
              {crate.name}
            </h2>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={close}
            className="rounded-lg border border-zinc-700 px-3 py-1 text-sm text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
          >
            Close
          </button>
        </div>

        {isPending ? (
          <div className="relative flex flex-col items-center justify-center gap-3 py-12" role="status">
            <span className="crate-opening-glow absolute h-24 w-24 rounded-full bg-violet-500/20 blur-2xl" aria-hidden="true" />
            <svg
              viewBox="0 0 48 48"
              fill="none"
              aria-hidden="true"
              className="crate-opening-art relative h-16 w-16 text-violet-200"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M7 17h34v25H7zM4 10h40v7H4zM24 10v32" />
              <path d="M24 10H14a5 5 0 1 1 5-5c0 3 5 5 5 5Zm0 0h10a5 5 0 1 0-5-5c0 3-5 5-5 5Z" />
            </svg>
            <p className="text-sm text-zinc-300">Opening...</p>
          </div>
        ) : shownResult ? (
          <div className="mt-5">
            <FlipRewardCard
              result={shownResult}
              revealed={rewardRevealed}
              onReveal={() => setRewardRevealed(true)}
            >
              {crate.quantity > 0 && !externallyManaged && (
                <button
                  type="button"
                  onClick={close}
                  className="mt-6 w-full rounded-lg border border-zinc-700 px-4 py-2 text-sm font-semibold hover:bg-zinc-800"
                >
                  Choose another crate
                </button>
              )}
            </FlipRewardCard>
          </div>
        ) : (
          <div className="my-8 rounded-xl border border-zinc-800 bg-zinc-950 p-5 text-center">
            <p className="text-sm text-zinc-400">
              You have {crate.quantity} {crate.quantity === 1 ? "crate" : "crates"}.
            </p>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-3">
          {!shownResult && !isPending && !externallyManaged && (
            <button
              type="button"
              disabled={crate.quantity < 1}
              onClick={() => void handleOpen()}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Open crate
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
