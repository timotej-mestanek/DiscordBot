"use client";

import Image from "next/image";
import { useState } from "react";
import type { FormEvent } from "react";
import { useConfirm } from "@/app/confirm-dialog-context";
import { canRevertShopLog } from "@/lib/shop-audit";
import type { ShopAuditLog } from "@/lib/shop-audit";

export type AdminShopProduct = {
  id: string;
  name: string;
  description: string;
  card_color: string;
  image_url: string | null;
  image_key: string | null;
  discord_price: number | null;
  twitch_price: number | null;
  active: boolean;
  removed_at: Date | null;
  product_type: "standard" | "black_market_crate" | "black_market_key";
  black_market_crate_id: string | null;
  black_market_crate: {
    id: string;
    name: string;
    requires_key: boolean;
    preview_image_url?: string | null;
    active?: boolean;
    starts_at?: Date | null;
    ends_at?: Date | null;
  } | null;
  add_to_inventory: boolean;
  activation_input_label: string | null;
  streamerbot_action: string;
  _count: { inventory: number; redemptions: number };
};
export type AdminShopCrate = { id: string; name: string; requires_key: boolean };
type ShopProductType = AdminShopProduct["product_type"];
type ShopProductFilter = "all" | "black_market" | "standard";

function isShopProductType(value: string): value is ShopProductType {
  return value === "standard" ||
    value === "black_market_crate" ||
    value === "black_market_key";
}

export type AdminShopDelivery = {
  event_id: string;
  product_id: string;
  account_id: string;
  action_key: string;
  attempts: number;
  last_error: string | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  created_at: Date;
  source_log_id: string | null;
  source_action: string | null;
};

export type AdminShopAuditLog = ShopAuditLog & {
  created_at: Date;
  actor: { display_name: string } | null;
  target: { display_name: string } | null;
};

export default function ShopAdminManager({
  products,
  deliveries,
  crates,
  shopLogs,
}: {
  products: AdminShopProduct[];
  deliveries: AdminShopDelivery[];
  crates: AdminShopCrate[];
  shopLogs: AdminShopAuditLog[];
}) {
  const confirm = useConfirm();
  const [selected, setSelected] = useState<AdminShopProduct | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [productFilter, setProductFilter] = useState<ShopProductFilter>("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revertingEventId, setRevertingEventId] = useState<string | null>(null);
  const [revertingLogId, setRevertingLogId] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [bulkCancelBusy, setBulkCancelBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [visibilityBusyId, setVisibilityBusyId] = useState<string | null>(null);
  const [removalBusyId, setRemovalBusyId] = useState<string | null>(null);
  const [productType, setProductType] = useState<AdminShopProduct["product_type"]>("standard");
  const [addToInventory, setAddToInventory] = useState(false);
  const [blackMarketCrateId, setBlackMarketCrateId] = useState("");
  const filteredProducts = products.filter((product) =>
    productFilter === "all" ||
    (productFilter === "standard"
      ? product.product_type === "standard"
      : product.product_type !== "standard"),
  );
  const revertedLogIds = new Set(
    shopLogs.flatMap((log) => log.reverted_log_id ? [log.reverted_log_id] : []),
  );
  const activeDeliveryLogIds = new Set(
    deliveries.flatMap((delivery) =>
      delivery.source_log_id ? [delivery.source_log_id] : [],
    ),
  );
  function canRevertActivity(log: AdminShopAuditLog) {
    return (
      canRevertShopLog(log) &&
      log.reverted_log_id === null &&
      !revertedLogIds.has(log.id) &&
      !activeDeliveryLogIds.has(log.id)
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const discordPrice = String(form.get("discordPrice") ?? "").trim();
    const twitchPrice = String(form.get("twitchPrice") ?? "").trim();
    const payload = {
      productId: selected?.id,
      name: String(form.get("name") ?? ""),
      description: String(form.get("description") ?? ""),
      cardColor: String(form.get("cardColor") ?? "#7c3aed"),
      discordPrice: discordPrice ? Number(discordPrice) : null,
      twitchPrice: twitchPrice ? Number(twitchPrice) : null,
      active: form.get("active") === "true",
      productType,
      blackMarketCrateId: productType === "standard" ? null : blackMarketCrateId,
      addToInventory: productType === "standard" && addToInventory,
      activationInputLabel:
        productType === "standard" && addToInventory
          ? String(form.get("activationInputLabel") ?? "").trim() || null
          : null,
      streamerbotAction: productType === "standard"
        ? String(form.get("streamerbotAction") ?? "")
        : "shop.redeemed",
    };
    try {
      const response = await fetch("/api/shop/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "The product could not be saved.");
        return;
      }
      window.location.reload();
    } catch (requestError) {
      console.error("Shop admin save failed:", requestError);
      setError("The product could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleProductVisibility(product: AdminShopProduct) {
    setError("");
    setVisibilityBusyId(product.id);
    try {
      const response = await fetch("/api/shop/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          name: product.name,
          description: product.description,
          cardColor: product.card_color,
          discordPrice: product.discord_price,
          twitchPrice: product.twitch_price,
          active: !product.active,
          productType: product.product_type,
          blackMarketCrateId: product.black_market_crate_id,
          addToInventory: product.product_type === "standard" && product.add_to_inventory,
          activationInputLabel:
            product.product_type === "standard" && product.add_to_inventory
              ? product.activation_input_label
              : null,
          streamerbotAction: product.product_type === "standard"
            ? product.streamerbot_action
            : "shop.redeemed",
        }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not change product visibility.");
        return;
      }
      window.location.reload();
    } catch (requestError) {
      console.error("Shop product visibility update failed:", requestError);
      setError("Could not change product visibility.");
    } finally {
      setVisibilityBusyId(null);
    }
  }

  async function removeProduct(product: AdminShopProduct) {
    if (
      !(await confirm({
        title: "Remove product from shop?",
        message:
          "This removes the offer from the shop without deleting the product, purchase history, or customers’ remaining inventory.",
        confirmLabel: "Remove from shop",
        danger: true,
      }))
    ) return;
    setError("");
    setRemovalBusyId(product.id);
    try {
      const response = await fetch("/api/shop/admin", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not remove the product from the shop.");
        return;
      }
      window.location.reload();
    } catch (requestError) {
      console.error("Shop product removal failed:", requestError);
      setError("Could not remove the product from the shop.");
    } finally {
      setRemovalBusyId(null);
    }
  }

  async function restoreProduct(product: AdminShopProduct) {
    setError("");
    setRemovalBusyId(product.id);
    try {
      const response = await fetch("/api/shop/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not restore the product to the shop.");
        return;
      }
      window.location.reload();
    } catch (requestError) {
      console.error("Shop product restoration failed:", requestError);
      setError("Could not restore the product to the shop.");
    } finally {
      setRemovalBusyId(null);
    }
  }

  async function cancelDelivery(delivery: AdminShopDelivery) {
    if (!delivery.source_log_id) return;
    if (
      delivery.attempts > 0 &&
      !(await confirm({
        title: "Reverse this purchase?",
        message:
          "Stop retries and reverse this purchase? Streamer.bot may already have applied the action before its error was recorded.",
        confirmLabel: "Reverse purchase",
        danger: true,
      }))
    ) return;
    setError("");
    setRevertingEventId(delivery.event_id);
    try {
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "shop-revert",
          logId: delivery.source_log_id,
        }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not cancel and revert this delivery.");
        return;
      }
      window.location.reload();
    } catch (requestError) {
      console.error("Shop delivery cancellation failed:", requestError);
      setError("Could not cancel and revert this delivery.");
    } finally {
      setRevertingEventId(null);
    }
  }

  async function revertShopOperation(logId: string) {
    setError("");
    setRevertingLogId(logId);
    try {
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "shop-revert", logId }),
      });
      const result: { error?: string } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not revert the shop operation.");
        return;
      }
      window.location.reload();
    } catch (requestError) {
      console.error("Shop operation revert failed:", requestError);
      setError("Could not revert the shop operation.");
    } finally {
      setRevertingLogId(null);
    }
  }

  async function cancelFailedDeliveries() {
    if (
      !(await confirm({
        title: "Cancel failed deliveries?",
        message:
          "Cancel every failed, still-pending shop delivery and refund or restore its item? Streamer.bot may already have applied some actions before their errors were recorded.",
        confirmLabel: "Cancel deliveries",
        danger: true,
      }))
    ) return;
    setError("");
    setNotice("");
    setBulkCancelBusy(true);
    try {
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "shop-cancel-failed" }),
      });
      const result: {
        error?: string;
        cancelled?: number;
        failed?: Array<{ eventId: string; error: string }>;
        remaining?: number;
      } = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Could not cancel failed deliveries.");
        return;
      }
      setNotice(
        `${result.cancelled ?? 0} failed deliver${result.cancelled === 1 ? "y" : "ies"} cancelled and reversed.` +
          (result.failed?.length ? ` ${result.failed.length} could not be cancelled; see errors below.` : "") +
          (result.remaining ? ` ${result.remaining} failed deliver${result.remaining === 1 ? "y" : "ies"} remain.` : ""),
      );
      if (result.failed?.length) {
        setError(result.failed.map((item) => `${item.eventId}: ${item.error}`).join("\n"));
      }
      window.setTimeout(() => window.location.reload(), 1800);
    } catch (requestError) {
      console.error("Bulk shop delivery cancellation failed:", requestError);
      setError("Could not cancel failed deliveries.");
    } finally {
      setBulkCancelBusy(false);
    }
  }

  async function uploadImage(file: File) {
    if (!selected) return;
    setError("");
    setImageBusy(true);
    const formData = new FormData();
    formData.set("productId", selected.id);
    formData.set("file", file);
    try {
      const response = await fetch("/api/shop/admin/image", {
        method: "POST",
        body: formData,
      });
      const result: {
        error?: string;
        imageUrl?: string;
        imageKey?: string;
        warning?: string;
      } = await response.json();
      if (!response.ok || !result.imageUrl || !result.imageKey) {
        setError(result.error ?? "Could not upload the product image.");
        return;
      }
      setSelected({
        ...selected,
        image_url: result.imageUrl,
        image_key: result.imageKey,
      });
      setError(result.warning ?? "");
    } catch (requestError) {
      console.error("Shop image upload failed:", requestError);
      setError("Could not upload the product image.");
    } finally {
      setImageBusy(false);
    }
  }

  async function removeImage() {
    if (!selected) return;
    setError("");
    setImageBusy(true);
    try {
      const response = await fetch("/api/shop/admin/image", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: selected.id }),
      });
      const result: { error?: string; imageRemoved?: boolean } = await response.json();
      if (!response.ok && !result.imageRemoved) {
        setError(result.error ?? "Could not remove the product image.");
        return;
      }
      setSelected({ ...selected, image_url: null, image_key: null });
      setError(result.error ?? "");
    } catch (requestError) {
      console.error("Shop image removal failed:", requestError);
      setError("Could not remove the product image.");
    } finally {
      setImageBusy(false);
    }
  }

  return (
    <section className="mt-5 space-y-5">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter shop products"
            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-zinc-900/70 p-1"
          >
            {([
              ["all", "All"],
              ["black_market", "Black Market"],
              ["standard", "Standard items"],
            ] as const).map(([filter, label]) => (
              <button
                key={filter}
                type="button"
                aria-pressed={productFilter === filter}
                onClick={() => setProductFilter(filter)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  productFilter === filter
                    ? "bg-violet-400/15 text-violet-100"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Create new product"
            title="Create new product"
            onClick={() => {
              setSelected(null);
              setProductType("standard");
              setAddToInventory(false);
              setBlackMarketCrateId("");
              setError("");
              setEditorOpen(true);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-violet-300/20 bg-violet-500/15 text-violet-100 transition hover:border-violet-300/40 hover:bg-violet-500/25"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5">
              <path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
            </svg>
          </button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/40 shadow-xl shadow-black/10">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-white/10 bg-white/[0.02] text-xs font-medium text-zinc-400">
            <tr>
              <th className="px-3 py-2.5">Product</th>
              <th className="px-3 py-2.5">Type</th>
              <th className="px-3 py-2.5">Prices</th>
              <th className="px-3 py-2.5">Inventory / uses</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          {([
            ["standard", "Standard items"],
            ["black_market_crate", "Black Market crates"],
            ["black_market_key", "Black Market keys"],
          ] as const).map(([type]) => {
            const group = filteredProducts.filter((product) => product.product_type === type);
            if (group.length === 0) return null;
            return (
              <tbody key={type} className="divide-y divide-white/[0.06]">
                {group.map((product) => (
                  <tr
                    key={product.id}
                    className={`transition-colors hover:bg-white/[0.025] ${
                      selected?.id === product.id ? "bg-violet-500/[0.06]" : ""
                    }`}
                  >
                    <td className="px-3 py-3">
                      <p className="font-semibold text-white">{product.name}</p>
                      <p className="mt-0.5 max-w-xs truncate text-xs text-zinc-500">{product.description}</p>
                    </td>
                    <td className="px-3 py-3 text-zinc-300">
                      {type === "standard" ? "Standard" : type === "black_market_crate" ? "Crate" : "Key"}
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-300">
                      <p>Discord: {product.discord_price?.toLocaleString("en-US") ?? "—"}</p>
                      <p className="mt-1">Twitch: {product.twitch_price?.toLocaleString("en-US") ?? "—"}</p>
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-300">
                      {product._count.inventory} inventories · {product._count.redemptions} uses
                    </td>
                    <td className="px-3 py-3">
                      <span className={product.removed_at
                        ? "rounded-full bg-zinc-800 px-2 py-1 text-xs text-zinc-400"
                        : product.active
                          ? "rounded-full bg-emerald-950 px-2 py-1 text-xs text-emerald-300"
                          : "rounded-full bg-amber-950 px-2 py-1 text-xs text-amber-300"}>
                        {product.removed_at ? "Removed" : product.active ? "Available" : "Hidden"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(product);
                            setProductType(product.product_type);
                            setAddToInventory(product.add_to_inventory);
                            setBlackMarketCrateId(product.black_market_crate_id ?? "");
                            setError("");
                            setEditorOpen(true);
                          }}
                          className="rounded-md border border-zinc-700 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-violet-600"
                        >
                          Edit
                        </button>
                        {product.removed_at ? (
                          <button
                            type="button"
                            disabled={removalBusyId !== null}
                            onClick={() => void restoreProduct(product)}
                            className="rounded-md border border-emerald-900 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/60 disabled:opacity-50"
                          >
                            {removalBusyId === product.id ? "…" : "Restore"}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={visibilityBusyId !== null}
                              onClick={() => void toggleProductVisibility(product)}
                              aria-label={`${product.active ? "Hide" : "Show"} ${product.name} in shop`}
                              className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                                product.active
                                  ? "border-amber-900 text-amber-200 hover:bg-amber-950/60"
                                  : "border-emerald-900 text-emerald-200 hover:bg-emerald-950/60"
                              }`}
                            >
                              {visibilityBusyId === product.id ? "…" : product.active ? "Hide" : "Show"}
                            </button>
                            <button
                              type="button"
                              disabled={removalBusyId !== null}
                              onClick={() => void removeProduct(product)}
                              className="rounded-md border border-red-900 px-2.5 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-950/60 disabled:opacity-50"
                            >
                              {removalBusyId === product.id ? "…" : "Remove"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
          {filteredProducts.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-zinc-500">
                  {products.length === 0 ? "No shop products yet." : "No products in this filter."}
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>

      {!editorOpen && error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-900 bg-red-950/50 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      {editorOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="shop-product-editor-title"
            className="max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-950 shadow-2xl"
          >
            <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950/95 px-4 py-3 backdrop-blur">
              <h2 id="shop-product-editor-title" className="text-lg font-bold text-white">
                {selected ? "Edit shop product" : "Create shop product"}
              </h2>
              <button
                type="button"
                aria-label="Close product editor"
                onClick={() => setEditorOpen(false)}
                className="rounded-md border border-zinc-700 px-3 py-1 text-sm text-zinc-300 hover:bg-zinc-800"
              >
                Close
              </button>
            </header>
            <div className="p-4">
              {error && (
                <p role="alert" className="mb-3 rounded-lg border border-red-900 bg-red-950/50 p-3 text-sm text-red-200">
                  {error}
                </p>
              )}
              <form
                key={selected?.id ?? "new"}
                onSubmit={save}
                className="grid gap-2.5 sm:grid-cols-2"
              >
        <label className="text-xs font-medium text-zinc-400 sm:col-span-2">
          {productType === "black_market_crate" ? "Product name · from crate" : "Product name"}
          <input
            key={`${productType}:${blackMarketCrateId}`}
            name="name"
            required
            maxLength={productType === "black_market_crate" ? 100 : 80}
            readOnly={productType === "black_market_crate"}
            defaultValue={
              productType === "black_market_crate"
                ? crates.find((crate) => crate.id === blackMarketCrateId)?.name ?? ""
                : selected?.name ?? ""
            }
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white read-only:text-zinc-400"
          />
          {productType === "black_market_crate" && (
            <span className="mt-1 block text-[11px] text-zinc-500">
              Automatically uses the selected crate name.
            </span>
          )}
        </label>
        <label className="text-xs font-medium text-zinc-400 sm:col-span-2">
          Shop description
          <textarea
            name="description"
            maxLength={500}
            rows={2}
            defaultValue={selected?.description ?? ""}
            className="mt-1 w-full resize-y rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="text-xs font-medium text-zinc-400">
          Card accent color
          <div className="mt-1 flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5">
            <input
              name="cardColor"
              type="color"
              defaultValue={selected?.card_color ?? "#7c3aed"}
              aria-label="Shop card accent color"
              className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent p-0"
            />
          </div>
        </label>
        <div className="text-xs font-medium text-zinc-400 sm:col-span-2">
          Product image
          {selected ? (
            <div className="mt-1 flex flex-wrap items-center gap-3 rounded-md border border-zinc-700 bg-zinc-950 p-2">
            <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900">
                {selected.image_url ? (
                  <Image
                    src={selected.image_url}
                    alt={`${selected.name} icon`}
                    fill
                    unoptimized
                    sizes="56px"
                    className="object-cover"
                  />
                ) : (
                  <span className="text-2xl" aria-hidden="true">◇</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer rounded-md border border-zinc-700 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800">
                  {imageBusy ? "Uploading…" : selected.image_url ? "Replace image" : "Upload image"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={imageBusy}
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void uploadImage(file);
                    }}
                  />
                </label>
                {selected.image_url && (
                  <button
                    type="button"
                    disabled={imageBusy}
                    onClick={() => void removeImage()}
                    className="rounded-md border border-red-900 px-2.5 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                  >
                    Remove image
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-1 rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-zinc-500">
              Save the product first to upload its image.
            </p>
          )}
        </div>
        <label className="text-xs font-medium text-zinc-400">
          Product type
          <select
            name="productType"
            value={productType}
            onChange={(event) => {
              const nextType = event.currentTarget.value;
              if (!isShopProductType(nextType)) return;
              setProductType(nextType);
              const selectedCrate = crates.find((crate) =>
                crate.id === blackMarketCrateId &&
                (nextType !== "black_market_key" || crate.requires_key),
              );
              if (nextType !== "standard" && !selectedCrate) {
                setBlackMarketCrateId(
                  crates.find((crate) =>
                    nextType !== "black_market_key" || crate.requires_key,
                  )?.id ?? "",
                );
              }
            }}
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          >
            <option value="standard">Standard shop item</option>
            <option value="black_market_crate">Black Market crate</option>
            <option value="black_market_key">Black Market key</option>
          </select>
        </label>
        {productType !== "standard" && (
          <label className="text-xs font-medium text-zinc-400">
            {productType === "black_market_crate" ? "Crate to sell" : "Key for crate"}
            <select
              name="blackMarketCrateId"
              required
              value={blackMarketCrateId}
              onChange={(event) => setBlackMarketCrateId(event.currentTarget.value)}
              className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="" disabled>Select a crate</option>
              {crates
                .filter((crate) =>
                  productType !== "black_market_key" ||
                  crate.requires_key ||
                  crate.id === blackMarketCrateId,
                )
                .map((crate) => (
                  <option key={crate.id} value={crate.id}>{crate.name}</option>
                ))}
            </select>
          </label>
        )}
        {productType === "standard" && (
          <label className="text-xs font-medium text-zinc-400 sm:col-span-2">
          Streamer.bot action key
          <input
            name="streamerbotAction"
            required
            maxLength={100}
            defaultValue={selected?.streamerbot_action ?? "shop.redeemed"}
            placeholder="shop.redeemed"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
          </label>
        )}
        <label className="text-xs font-medium text-zinc-400">
          Price · Discord points
          <input
            name="discordPrice"
            type="number"
            min="1"
            max="1000000000"
            defaultValue={selected?.discord_price ?? ""}
            placeholder="Not available"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="text-xs font-medium text-zinc-400">
          Price · Twitch CustomBody
          <input
            name="twitchPrice"
            type="number"
            min="1"
            max="1000000000"
            defaultValue={selected?.twitch_price ?? ""}
            placeholder="Not available"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
        </label>
        {productType === "standard" && <label className="text-xs font-medium text-zinc-400">
          Purchase behavior
          <select
            name="addToInventory"
            value={String(addToInventory)}
            onChange={(event) => setAddToInventory(event.currentTarget.value === "true")}
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          >
            <option value="false">Use immediately; do not add to inventory</option>
            <option value="true">Add to inventory for later use</option>
          </select>
        </label>}
        {productType === "standard" && addToInventory && <label className="text-xs font-medium text-zinc-400 sm:col-span-2">
          Activation input label (optional)
          <input
            name="activationInputLabel"
            maxLength={120}
            defaultValue={selected?.activation_input_label ?? ""}
            placeholder="For example: Enter RGB color (e.g. 255, 0, 0)"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
          <span className="mt-1 block text-[11px] text-zinc-500">
            When users activate this inventory item, they will be asked for this text.
          </span>
        </label>}
        <label className="text-xs font-medium text-zinc-400">
          Status
          <select
            name="active"
            defaultValue={String(selected?.active ?? false)}
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
          >
            <option value="true">Available in shop</option>
            <option value="false">Hidden</option>
          </select>
        </label>
        {selected && (
          <p className="flex items-end text-xs text-zinc-500">
            {selected._count.inventory} inventories · {selected._count.redemptions} redemptions
          </p>
        )}
                <div className="flex justify-end gap-2 sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={busy}
                    className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold hover:bg-violet-500 disabled:opacity-50"
                  >
                    {busy ? "Saving…" : selected ? "Save product" : "Create product"}
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      )}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/40 p-4">
        <h3 className="text-sm font-semibold text-zinc-200">Shop operations and history</h3>
        <p className="mt-1 text-xs text-zinc-500">
          Review shop changes, purchases, and redemptions. Supported operations can
          be reverted here; pending deliveries can be managed from the queue below.
        </p>
        <ol className="mt-3 max-h-96 divide-y divide-zinc-800 overflow-x-hidden overflow-y-auto overscroll-contain">
          {shopLogs.map((log) => (
            <li key={log.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{log.action}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {new Date(log.created_at).toLocaleString("en-GB")} ·{" "}
                    {log.actor?.display_name ?? "System"}
                    {log.target ? ` → ${log.target.display_name}` : ""}
                  </p>
                  <pre className="mt-2 max-w-full whitespace-pre-wrap break-words text-xs text-zinc-500 [overflow-wrap:anywhere]">
                    {JSON.stringify(log.details)}
                  </pre>
                </div>
                {canRevertActivity(log) ? (
                  <button
                    type="button"
                    disabled={revertingLogId !== null}
                    onClick={() => void revertShopOperation(log.id)}
                    className="rounded-lg border border-amber-800 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-950 disabled:opacity-50"
                  >
                    {revertingLogId === log.id ? "Reverting…" : "Revert"}
                  </button>
                ) : (
                  <span className="text-xs text-zinc-500">
                    {log.reverted_log_id !== null || revertedLogIds.has(log.id)
                      ? "Reverted"
                      : activeDeliveryLogIds.has(log.id)
                        ? "See delivery queue"
                        : "Not reversible"}
                  </span>
                )}
              </div>
            </li>
          ))}
          {shopLogs.length === 0 && (
            <li className="py-3 text-sm text-zinc-500">No shop operations yet.</li>
          )}
        </ol>
      </section>
      <section className="rounded-2xl border border-white/10 bg-zinc-900/40 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-200">Streamer.bot delivery queue</h3>
            <p className="mt-1 text-xs text-zinc-500">
              Events remain queued until acknowledged. Failed events can be stopped and reversed;
              the action may already have run if its acknowledgement was lost.
            </p>
          </div>
          <button
            type="button"
            disabled={bulkCancelBusy || revertingEventId !== null}
            onClick={() => void cancelFailedDeliveries()}
            className="rounded-lg border border-red-800 px-3 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-950/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {bulkCancelBusy ? "Cancelling failed…" : "Cancel all failed deliveries"}
          </button>
        </div>
        {notice && (
          <p role="status" className="mt-3 rounded-lg border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-200">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 whitespace-pre-wrap rounded-lg border border-red-900 bg-red-950/50 p-3 text-sm text-red-200">
            {error}
          </p>
        )}
        <ol className="mt-3 max-h-96 divide-y divide-zinc-800 overflow-x-hidden overflow-y-auto overscroll-contain">
          {deliveries.map((delivery) => (
            <li key={delivery.event_id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 max-w-full break-all font-medium">
                  {delivery.product_id} · {delivery.action_key}
                </span>
                <span
                  className={`shrink-0 ${
                    delivery.cancelled_at
                      ? "text-zinc-400"
                      : delivery.delivered_at
                        ? "text-emerald-300"
                        : "text-amber-300"
                  }`}
                >
                  {delivery.cancelled_at
                    ? "Cancelled"
                    : delivery.delivered_at
                      ? "Delivered"
                      : delivery.last_error
                        ? "Failed · will retry"
                        : "Queued"}
                </span>
              </div>
              <p className="mt-1 break-all font-mono text-xs text-zinc-500">
                {delivery.event_id}
              </p>
              <p className="mt-1 break-words text-xs text-zinc-500 [overflow-wrap:anywhere]">
                Attempts: {delivery.attempts}
                {delivery.last_error ? ` · Last error: ${delivery.last_error}` : ""}
              </p>
              {!delivery.cancelled_at &&
                !delivery.delivered_at &&
                (delivery.attempts === 0 || delivery.last_error !== null) &&
                delivery.source_log_id &&
                (delivery.source_action === "shop.purchased" ||
                  delivery.source_action === "shop.redeemed") && (
                  <button
                    type="button"
                    disabled={revertingEventId !== null}
                    onClick={() => void cancelDelivery(delivery)}
                    className="mt-2 rounded-lg border border-amber-700 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-950/50 disabled:opacity-50"
                  >
                    {revertingEventId === delivery.event_id
                      ? "Cancelling…"
                      : delivery.source_action === "shop.purchased"
                        ? delivery.attempts > 0
                          ? "Refund & stop retries"
                          : "Refund points & cancel"
                        : delivery.attempts > 0
                          ? "Restore item & stop retries"
                          : "Restore item & cancel"}
                  </button>
                )}
            </li>
          ))}
          {deliveries.length === 0 && (
            <li className="py-3 text-sm text-zinc-500">No delivery events yet.</li>
          )}
        </ol>
      </section>
    </section>
  );
}
