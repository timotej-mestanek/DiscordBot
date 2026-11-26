"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useConfirm } from "@/app/confirm-dialog-context";
import ImageUpload from "@/components/admin/ImageUpload";
import {
  createCrate,
  deleteCrate,
  updateCrate,
} from "@/lib/black-market/admin-actions";
import type { AdminActionResult } from "@/lib/black-market/admin-actions";

export type AdminCrate = {
  id: string;
  name: string;
  active: boolean;
  requiresKey: boolean;
  startsAt: string | null;
  endsAt: string | null;
  previewImageUrl: string | null;
  openingVideoGoldUrl: string | null;
  openingVideoNormalUrl: string | null;
  inventoryCount: number;
};

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function OpeningVideoUpload({
  crateId,
  variant,
  value,
  onChange,
}: {
  crateId: string;
  variant: "gold" | "normal";
  value: string;
  onChange: (value: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file?: File) {
    if (!file) return;
    setError("");
    if (!file.name.toLowerCase().endsWith(".webm")) {
      setError("Choose a WebM video.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError("Opening videos must be no larger than 100 MB.");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(crateId)) {
      setError("Enter a valid crate ID before uploading its video.");
      return;
    }
    setBusy(true);
    const formData = new FormData();
    formData.set("file", file);
    formData.set("type", "crate-opening-video");
    formData.set("crateId", crateId);
    formData.set("variant", variant);
    try {
      const response = await fetch("/api/admin/upload", { method: "POST", body: formData });
      const result: { url?: string; error?: string } = await response.json();
      if (!response.ok || !result.url) {
        setError(result.error ?? "Could not upload the opening video.");
        return;
      }
      onChange(result.url);
    } catch (uploadError) {
      console.error("Black Market crate video upload failed:", uploadError);
      setError("Could not upload the opening video.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium text-zinc-200">{variant}.webm</span>
      <div className="flex flex-wrap items-center gap-3">
       
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
        >
          {busy ? "Uploading…" : value ? "Replace video" : `Upload ${variant}.webm`}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Remove ${variant} opening video`}
            title={`Remove ${variant} opening video`}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-700 text-zinc-300 hover:border-red-800 hover:text-red-300"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4">
              <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
            </svg>
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".webm,video/webm"
          className="sr-only"
          onChange={(event) => void upload(event.currentTarget.files?.[0])}
        />
      </div>
      <p className="text-xs text-zinc-500">WebM, maximum 100 MB</p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}

function dateInput(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function actionError(result: AdminActionResult) {
  if (result.type === "success") return "";
  const messages: Record<string, string> = {
    FORBIDDEN: "You do not have permission to change crates.",
    VALIDATION_ERROR: "Check the crate details and date range.",
    NOT_FOUND: "This crate no longer exists. Refresh and try again.",
    CONFLICT: "A crate with this ID already exists.",
    LINKED_PRODUCTS: "This crate is linked to shop products. Remove those products before deleting it.",
    KEY_PRODUCTS_EXIST: "Remove or change this crate's key products before disabling its key requirement.",
    CONFIRMATION_REQUIRED: "Confirm the deletion to continue.",
    INTERNAL_ERROR: "The crate could not be saved.",
  };
  return messages[result.code];
}

export default function CrateManager({
  editCrate,
}: {
  editCrate?: AdminCrate;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState(editCrate?.previewImageUrl ?? "");
  const [openingVideoGoldUrl, setOpeningVideoGoldUrl] = useState(editCrate?.openingVideoGoldUrl ?? "");
  const [openingVideoNormalUrl, setOpeningVideoNormalUrl] = useState(editCrate?.openingVideoNormalUrl ?? "");
  const [crateId, setCrateId] = useState(editCrate?.id ?? "");

  const initialValues = editCrate;

  async function toggleActive() {
    if (!initialValues) return;
    setBusy(true);
    setError("");
    try {
      const result = await updateCrate(initialValues.id, {
        id: initialValues.id,
        name: initialValues.name,
        active: !initialValues.active,
        requiresKey: initialValues.requiresKey,
        startsAt: initialValues.startsAt,
        endsAt: initialValues.endsAt ?? "",
        previewImageUrl: initialValues.previewImageUrl,
        openingVideoGoldUrl: initialValues.openingVideoGoldUrl,
        openingVideoNormalUrl: initialValues.openingVideoNormalUrl,
      });
      const message = actionError(result);
      if (message) {
        setError(message);
      } else {
        router.refresh();
      }
    } catch (toggleError) {
      console.error("Black Market crate visibility update failed:", toggleError);
      setError("Could not change crate visibility.");
    } finally {
      setBusy(false);
    }
  }

  async function save(formData: FormData) {
    setBusy(true);
    setError("");
    const rawStarts = String(formData.get("startsAt") ?? "");
    const rawEnds = String(formData.get("endsAt") ?? "");
    const input = {
      id: String(formData.get("id") ?? "").trim(),
      name: String(formData.get("name") ?? "").trim(),
      active: formData.get("active") === "on",
      requiresKey: formData.get("requiresKey") === "on",
      startsAt: dateInput(rawStarts),
      endsAt: dateInput(rawEnds) ?? "",
      previewImageUrl: previewUrl || null,
      openingVideoGoldUrl: openingVideoGoldUrl || null,
      openingVideoNormalUrl: openingVideoNormalUrl || null,
    };
    try {
      const result = initialValues
        ? await updateCrate(initialValues.id, input)
        : await createCrate(input);
      const message = actionError(result);
      if (message) {
        setError(message);
        return;
      }
      setOpen(false);
      router.refresh();
    } catch (saveError) {
      console.error("Black Market crate save failed:", saveError);
      setError("The crate could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!initialValues) return;
    const warning = initialValues.inventoryCount > 0
      ? ` This also removes ${initialValues.inventoryCount} users' crate inventory records.`
      : "";
    if (!(await confirm({
      title: `Delete ${initialValues.name}?`,
      message: `${warning.trim()} This cannot be undone.`,
      confirmLabel: "Delete crate",
      danger: true,
    }))) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await deleteCrate(initialValues.id);
      const message = actionError(result);
      if (message) {
        setError(message);
        return;
      }
      router.refresh();
    } catch (removeError) {
      console.error("Black Market crate deletion failed:", removeError);
      setError("The crate could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  if (!editCrate) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold hover:bg-violet-500"
        >
          Create Crate
        </button>
        {open && (
          <CrateForm
            busy={busy}
            error={error}
            crateId={crateId}
            onCrateIdChange={setCrateId}
            previewUrl={previewUrl}
            openingVideoGoldUrl={openingVideoGoldUrl}
            openingVideoNormalUrl={openingVideoNormalUrl}
            onPreviewChange={setPreviewUrl}
            onOpeningVideoGoldChange={setOpeningVideoGoldUrl}
            onOpeningVideoNormalChange={setOpeningVideoNormalUrl}
            onClose={() => setOpen(false)}
            onSubmit={save}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggleActive()}
          aria-label={`${editCrate.active ? "Deactivate" : "Activate"} ${editCrate.name}`}
          title={editCrate.active ? "Active — click to deactivate" : "Inactive — click to activate"}
          className={`flex h-9 w-9 items-center justify-center rounded-lg border disabled:opacity-50 ${
            editCrate.active
              ? "border-emerald-900 text-emerald-300 hover:bg-emerald-950/40"
              : "border-red-900 text-red-400 hover:bg-red-950/40"
          }`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-4 w-4"
            style={!editCrate.active ? { transform: "rotate(180deg)" } : undefined}
          >
            <path
              d="M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3Zm0 0 5-8a2 2 0 0 1 2 2l-1 6h5a2 2 0 0 1 1.9 2.6l-2.2 7A2 2 0 0 1 15.8 21H7"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.7"
            />
          </svg>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setOpen(true);
          }}
          aria-label={`Edit ${editCrate.name}`}
          title={`Edit ${editCrate.name}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 text-zinc-200 hover:border-zinc-500"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4">
            <path d="m15 5 4 4M4 20l4.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
          </svg>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void remove()}
          aria-label={`Delete ${editCrate.name}`}
          title={`Delete ${editCrate.name}`}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-900 text-red-300 hover:bg-red-950/50 disabled:opacity-50"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4">
            <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          </svg>
        </button>
      </div>
      {error && !open && <span role="alert" className="max-w-48 text-right text-xs text-red-300">{error}</span>}
      {open && (
        <CrateForm
          crate={editCrate}
          busy={busy}
          error={error}
          crateId={crateId}
          onCrateIdChange={setCrateId}
          previewUrl={previewUrl}
          openingVideoGoldUrl={openingVideoGoldUrl}
          openingVideoNormalUrl={openingVideoNormalUrl}
          onPreviewChange={setPreviewUrl}
          onOpeningVideoGoldChange={setOpeningVideoGoldUrl}
          onOpeningVideoNormalChange={setOpeningVideoNormalUrl}
          onClose={() => setOpen(false)}
          onSubmit={save}
          onDelete={remove}
        />
      )}
    </div>
  );
}

function CrateForm({
  crate,
  busy,
  error,
  crateId,
  onCrateIdChange,
  previewUrl,
  openingVideoGoldUrl,
  openingVideoNormalUrl,
  onPreviewChange,
  onOpeningVideoGoldChange,
  onOpeningVideoNormalChange,
  onClose,
  onSubmit,
  onDelete,
}: {
  crate?: AdminCrate;
  busy: boolean;
  error: string;
  crateId: string;
  onCrateIdChange: (value: string) => void;
  previewUrl: string;
  openingVideoGoldUrl: string;
  openingVideoNormalUrl: string;
  onPreviewChange: (value: string) => void;
  onOpeningVideoGoldChange: (value: string) => void;
  onOpeningVideoNormalChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (formData: FormData) => void;
  onDelete?: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        action={onSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={crate ? "Edit Black Market crate" : "Create Black Market crate"}
        className="app-fixed-dialog app-fixed-dialog--wide space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{crate ? "Edit crate" : "Create crate"}</h2>
          </div>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm text-zinc-300">
            <span className="block">ID (slug)</span>
            <input
              name="id"
              required
              maxLength={64}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              value={crateId}
              onChange={(event) => onCrateIdChange(event.currentTarget.value)}
              readOnly={!!crate || !!openingVideoGoldUrl || !!openingVideoNormalUrl}
              placeholder="summer-crate"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white read-only:text-zinc-500"
            />
          </label>
          <label className="space-y-2 text-sm text-zinc-300">
            <span className="block">Name</span>
            <input
              name="name"
              required
              maxLength={100}
              defaultValue={crate?.name}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
            />
          </label>
          <label className="space-y-2 text-sm text-zinc-300">
            <span className="block">Starts at</span>
            <input
              name="startsAt"
              type="datetime-local"
              defaultValue={localDateTime(crate?.startsAt ?? null)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
            />
          </label>
          <label className="space-y-2 text-sm text-zinc-300">
            <span className="block">Ends at</span>
            <input
              name="endsAt"
              type="datetime-local"
              required
              defaultValue={localDateTime(crate?.endsAt ?? null)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
            />
          </label>
        </div>
        <div className="flex gap-5">
           <label className="flex items-center gap-2 text-sm text-zinc-200">
          <input type="checkbox" name="active" defaultChecked={crate?.active ?? true} />
          Active and visible to users
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-200">
          <input type="checkbox" name="requiresKey" defaultChecked={crate?.requiresKey ?? true} />
          Requires a crate-specific key to open
        </label>
        </div>
<ImageUpload type="crate-preview" label="Preview image" value={previewUrl} onChange={onPreviewChange} />
     
        
        <div className="space-x-4 flex">
            <OpeningVideoUpload
            crateId={crateId}
            variant="normal"
            value={openingVideoNormalUrl}
            onChange={onOpeningVideoNormalChange}
          />

          <OpeningVideoUpload
            crateId={crateId}
            variant="gold"
            value={openingVideoGoldUrl}
            onChange={onOpeningVideoGoldChange}
          />
        
        </div>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-800 pt-4">
          {onDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              aria-label="Delete crate"
              title="Delete crate"
              className="mr-auto flex h-10 w-10 items-center justify-center rounded-lg border border-red-900 text-red-300 hover:bg-red-950/50 disabled:opacity-50"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4">
                <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
              </svg>
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-200">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold hover:bg-violet-500 disabled:opacity-50">
            {busy ? "Saving…" : "Save crate"}
          </button>
        </div>
      </form>
    </div>
  );
}
