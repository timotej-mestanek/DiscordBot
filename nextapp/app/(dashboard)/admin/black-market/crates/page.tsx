import Link from "next/link";
import Image from "next/image";
import { prisma } from "@/lib/prisma";
import CrateManager, { type AdminCrate } from "./CrateManager";

export const dynamic = "force-dynamic";

function crateDate(value: Date) {
  const parts = new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "numeric",
    timeZone: "Europe/Prague",
  }).formatToParts(value);
  const day = parts.find((part) => part.type === "day")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return `${day}.${month}.`;
}

function crateDateRange(startsAt: Date | null, endsAt: Date | null) {
  const start = startsAt ? crateDate(startsAt) : "Anytime";
  const end = endsAt
    ? `${crateDate(endsAt)} ${new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "Europe/Prague",
      }).format(endsAt)}`
    : "No end";
  return `${start} - ${end}`;
}

function AccessKeyIcon({ requiresKey }: { requiresKey: boolean }) {
  return (
    <span
      role="img"
      aria-label={requiresKey ? "Key required" : "Key not required"}
      title={requiresKey ? "Key required" : "Key not required"}
      className={requiresKey ? "text-emerald-300" : "text-red-400"}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5">
        <circle cx="8" cy="15" r="5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="m11.5 11.5 9-9M16 3h4.5v4.5M14.5 8.5l2 2"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    </span>
  );
}

function OpeningVideoStatus({
  hasGold,
  hasNormal,
}: {
  hasGold: boolean;
  hasNormal: boolean;
}) {
  const count = Number(hasGold) + Number(hasNormal);
  const label = `Opening videos: ${count} of 2 configured`;
  const color =
    count === 2 ? "text-emerald-300" : count === 1 ? "text-amber-300" : "text-red-400";

  return (
    <span role="img" aria-label={label} title={label} className={color}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-6 w-6">
        <rect
          x="2.5"
          y="5.5"
          width="19"
          height="13"
          rx="4"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path d="m10 9 5.5 3-5.5 3z" fill="currentColor" />
      </svg>
    </span>
  );
}

function CrateIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5">
      <path
        d="m3 7 9-4 9 4v10l-9 4-9-4V7Z"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
      <path
        d="m3.5 7.5 8.5 4 8.5-4M12 12v8.5M7.5 5l9 4.2"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function CrateActions({ crate }: { crate: AdminCrate }) {
  return (
    <div className="flex justify-end gap-2">
      <Link
        href={`/admin/black-market/crates/${encodeURIComponent(crate.id)}`}
        aria-label={`Manage items in ${crate.name}`}
        title={`Manage items in ${crate.name}`}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 text-zinc-200 hover:border-violet-600 hover:text-violet-200"
      >
        <CrateIcon />
      </Link>
      <CrateManager editCrate={crate} />
    </div>
  );
}

export default async function BlackMarketCratesPage() {
  const crates = await prisma.blackMarketCrate.findMany({
    orderBy: [{ created_at: "desc" }, { name: "asc" }],
    include: { _count: { select: { inventories: true } } },
  });
  const crateRows = crates.map((crate) => {
    const managedCrate: AdminCrate = {
      id: crate.id,
      name: crate.name,
      active: crate.active,
      requiresKey: crate.requires_key,
      startsAt: crate.starts_at?.toISOString() ?? null,
      endsAt: crate.ends_at?.toISOString() ?? null,
      previewImageUrl: crate.preview_image_url,
      openingVideoGoldUrl: crate.opening_video_gold_url,
      openingVideoNormalUrl: crate.opening_video_normal_url,
      inventoryCount: crate._count.inventories,
    };
    return { crate, managedCrate };
  });

  return (
    <section>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Black Market crates</h1>
          <p className="mt-2 text-sm text-zinc-400">Create crates and choose what can drop.</p>
        </div>
        <CrateManager />
      </div>
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/60">
        <table className="hidden w-full text-left text-sm xl:table">
          <thead className="border-b border-zinc-800 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-2 py-3">Preview</th>
              <th className="px-2 py-3">Name</th>
              <th className="px-2 py-3">Access</th>
              <th className="px-2 py-3">Starts / ends</th>
              <th className="px-2 py-3">Videos</th>
              <th className="px-2 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {crateRows.map(({ crate, managedCrate }) => (
              <tr key={crate.id}>
                <td className="px-2 py-3">
                  {crate.preview_image_url ? (
                    <Image
                      src={crate.preview_image_url}
                      alt=""
                      width={64}
                      height={48}
                      unoptimized
                      className="h-12 w-16 rounded-md object-cover"
                    />
                  ) : <span className="text-zinc-600">—</span>}
                </td>
                <td className="px-2 py-3">
                  <p className="break-words font-semibold text-white">{crate.name}</p>
                </td>
                <td className="px-2 py-3">
                  <AccessKeyIcon requiresKey={crate.requires_key} />
                </td>
                <td className="px-2 py-3">
                  {crateDateRange(crate.starts_at, crate.ends_at)}
                </td>
                <td className="px-2 py-3">
                  <OpeningVideoStatus
                    hasGold={!!crate.opening_video_gold_url}
                    hasNormal={!!crate.opening_video_normal_url}
                  />
                </td>
                <td className="px-2 py-3">
                  <CrateActions crate={managedCrate} />
                </td>
              </tr>
            ))}
            {crateRows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-6 text-center text-zinc-500">
                  No crates yet. Create the first one to get started.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="divide-y divide-zinc-800 xl:hidden">
          {crateRows.map(({ crate, managedCrate }) => (
            <article key={crate.id} className="space-y-3 p-3">
              <div className="flex min-w-0 items-center gap-3">
                {crate.preview_image_url ? (
                  <Image
                    src={crate.preview_image_url}
                    alt=""
                    width={64}
                    height={48}
                    unoptimized
                    className="h-12 w-16 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-16 shrink-0 items-center justify-center text-zinc-600">—</span>
                )}
                <div className="min-w-0">
                  <p className="break-words font-semibold text-white">{crate.name}</p>
                  <p className="mt-1 text-sm text-zinc-400">
                    {crateDateRange(crate.starts_at, crate.ends_at)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AccessKeyIcon requiresKey={crate.requires_key} />
                  <OpeningVideoStatus
                    hasGold={!!crate.opening_video_gold_url}
                    hasNormal={!!crate.opening_video_normal_url}
                  />
                </div>
                <CrateActions crate={managedCrate} />
              </div>
            </article>
          ))}
          {crateRows.length === 0 && (
            <p className="px-2 py-6 text-center text-zinc-500">
              No crates yet. Create the first one to get started.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
