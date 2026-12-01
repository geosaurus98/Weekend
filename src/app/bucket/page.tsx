"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { BucketListItem } from "@/lib/domain/types";
import { useHomeWeather, useWeekend } from "@/components/store";
import { BucketForm } from "@/components/BucketForm";
import { Empty, Sheet, Stat, toast } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { setBucketStatus } from "@/lib/db/repo";
import { getDb } from "@/lib/db/database";
import { bucketAlignment } from "@/lib/engine/bucket-match";
import { CATEGORY_MAP } from "@/lib/data/categories";
import { addDays, formatNzDate, nzDate, upcomingFriday } from "@/lib/time/nz";

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

const IDEAS: Partial<BucketListItem>[] = [
  { name: "Summit Avalanche Peak", type: "challenge", category: "hiking", relatedActivityIds: ["avalanche-peak"], preferredSeasons: ["summer", "autumn"], idealWeather: "clear" },
  { name: "See Hector's dolphins in Akaroa", type: "adventure", category: "nature", relatedActivityIds: ["akaroa-harbour-cruise"], idealWeather: "calm" },
  { name: "Stargaze at Lake Tekapo", type: "travel", category: "scenic", relatedActivityIds: ["tekapo-dark-sky"], idealWeather: "clear" },
  { name: "Learn to ski or snowboard", type: "skill", category: "snow", relatedActivityIds: ["mount-hutt"], preferredSeasons: ["winter"] },
  { name: "Walk through Cave Stream", type: "adventure", category: "adventure", relatedActivityIds: ["cave-stream"], preferredSeasons: ["summer"], idealWeather: "dry" },
  { name: "Build and race a small robot", type: "skill", category: "tech" },
  { name: "Join a social sports team", type: "social", category: "sport", relatedActivityIds: ["social-basketball"] },
];

export default function BucketPage() {
  const w = useWeekend();
  const { snapshot } = useHomeWeather();
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [editing, setEditing] = useState<BucketListItem | null>(null);
  const [adding, setAdding] = useState<Partial<BucketListItem> | null>(null);

  const sat = addDays(upcomingFriday(nzDate()), 1);
  const items = useMemo(
    () =>
      w.bucket
        .filter((b) => (filter === "all" ? true : filter === "done" ? b.status === "done" : b.status !== "done"))
        .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.name.localeCompare(b.name)),
    [w.bucket, filter],
  );

  if (!w.ready) return <Loading />;
  const done = w.bucket.filter((b) => b.status === "done").length;
  const pct = w.bucket.length ? Math.round((done / w.bucket.length) * 100) : 0;
  const unusedIdeas = IDEAS.filter((i) => !w.bucket.some((b) => b.name === i.name));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Bucket list</h1>
          <p className="text-muted">Things you want to do someday. We&apos;ll flag them when the season, weather, budget and distance line up.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/map?layer=bucket" className="btn-ghost">
            🗺️ Map
          </Link>
          <button className="btn-primary" onClick={() => setAdding({})}>
            + Add item
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Items" value={w.bucket.length} />
        <Stat label="Done" value={done} hint={`${pct}% complete`} />
        <Stat label="Planned" value={w.bucket.filter((b) => b.status === "planned").length} />
        <Stat label="High priority" value={w.bucket.filter((b) => b.priority === "high" && b.status !== "done").length} />
      </div>
      {w.bucket.length > 0 && (
        <div className="h-3 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Bucket list progress">
          <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
        </div>
      )}

      <div className="flex gap-2">
        {(["open", "done", "all"] as const).map((f) => (
          <button key={f} className={`chip ${filter === f ? "chip-on" : ""}`} onClick={() => setFilter(f)}>
            {f === "open" ? "To do" : f === "done" ? "Done" : "All"}
          </button>
        ))}
      </div>

      {items.length ? (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((b) => {
            const al = bucketAlignment(b, { date: sat, budget: Math.max(w.prefs.defaults.maxBudget, 200), origin: w.prefs.home, maxTravelMinutes: Math.max(w.prefs.defaults.maxTravelMinutes, 180), weather: snapshot, activitiesById: w.activitiesById });
            const related = b.relatedActivityIds.map((id) => w.activitiesById.get(id)).filter(Boolean);
            return (
              <li key={b.id} className={`card space-y-2 p-4 ${b.status === "done" ? "opacity-70" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {b.category ? `${CATEGORY_MAP[b.category].emoji} ` : ""}
                      {b.type} · {b.priority} priority
                    </div>
                    <div className={`font-display text-base font-bold ${b.status === "done" ? "line-through" : ""}`}>{b.name}</div>
                    {b.description && <p className="text-sm text-muted">{b.description}</p>}
                  </div>
                  <select
                    className="input w-auto py-1 text-xs"
                    value={b.status}
                    aria-label={`Status of ${b.name}`}
                    onChange={async (e) => {
                      await setBucketStatus(b.id, e.target.value as BucketListItem["status"]);
                      if (e.target.value === "done") toast("🎉 Ticked off!");
                    }}
                  >
                    <option value="idea">Idea</option>
                    <option value="planned">Planned</option>
                    <option value="done">Done</option>
                  </select>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-muted">
                  {b.estimatedCostNZD != null && <span>💲 ~${b.estimatedCostNZD}</span>}
                  {b.estimatedDurationHours != null && <span>⏱️ {b.estimatedDurationHours} h</span>}
                  {b.preferredSeasons.length > 0 && <span className="capitalize">🍂 {b.preferredSeasons.join("/")}</span>}
                  {b.idealWeather !== "any" && <span>☁️ {b.idealWeather}</span>}
                  {b.targetDate && <span>🎯 by {formatNzDate(b.targetDate)}</span>}
                </div>
                {b.status !== "done" && (
                  <div className={`rounded-lg px-2 py-1 text-xs ${al.aligned ? "bg-good/15 text-good" : "bg-surface2 text-muted"}`}>
                    {al.aligned ? `✨ Good this weekend: ${al.reasons.join(" · ")}` : al.blockers.length ? `Not yet: ${al.blockers.join(" · ")}` : "Add a related activity, season or cost to get alerts"}
                  </div>
                )}
                {related.length > 0 && (
                  <div className="text-xs">
                    Related:{" "}
                    {related.map((a) => (
                      <Link key={a!.id} href={`/activity/${encodeURIComponent(a!.id)}`} className="font-semibold text-brand underline">
                        {a!.name}
                      </Link>
                    ))}
                  </div>
                )}
                {b.requirements && <div className="text-xs">Needs: {b.requirements}</div>}
                {b.notes && <div className="text-xs text-muted">{b.notes}</div>}
                <div className="flex gap-3 pt-1 text-xs font-semibold">
                  <button className="text-brand" onClick={() => setEditing(b)}>
                    Edit
                  </button>
                  <button
                    className="text-bad"
                    onClick={async () => {
                      if (confirm(`Remove "${b.name}"?`)) await getDb().bucket.delete(b.id);
                    }}
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty emoji="🎯" title={filter === "done" ? "Nothing ticked off yet" : "Your bucket list is empty"}>
          Add experiences you want to have — or start with an idea below.
        </Empty>
      )}

      {unusedIdeas.length > 0 && (
        <div className="space-y-2">
          <h2 className="h2">Ideas to add</h2>
          <div className="flex flex-wrap gap-2">
            {unusedIdeas.map((i) => (
              <button key={i.name} className="chip" onClick={() => setAdding(i)}>
                + {i.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <Sheet open={!!adding} onClose={() => setAdding(null)} title="Add to bucket list">
        {adding && <BucketForm initial={adding} onDone={() => setAdding(null)} />}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Edit bucket-list item">
        {editing && <BucketForm existing={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </div>
  );
}
