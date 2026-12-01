"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CompletedExperience } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { LogExperienceSheet } from "@/components/LogExperienceSheet";
import { Empty, Section, Stat } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { computeAnalytics } from "@/lib/engine/analytics";
import { CATEGORY_MAP } from "@/lib/data/categories";
import { getDb } from "@/lib/db/database";
import { formatNzDate } from "@/lib/time/nz";

export default function HistoryPage() {
  const w = useWeekend();
  const [logOpen, setLogOpen] = useState(false);
  const [editing, setEditing] = useState<CompletedExperience | null>(null);
  const stats = useMemo(() => computeAnalytics(w.history, w.bucket), [w.history, w.bucket]);

  if (!w.ready) return <Loading />;
  const maxMonth = Math.max(1, ...stats.byMonth.map((m) => m.count));
  const maxSeason = Math.max(1, ...Object.values(stats.bySeason));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">History & stats</h1>
          <p className="text-muted">Logging is optional and quick — ratings help tune your recommendations.</p>
        </div>
        <button className="btn-primary" onClick={() => setLogOpen(true)}>
          + Log an experience
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Experiences" value={stats.total} />
        <Stat label="New things tried" value={stats.newExperiences} />
        <Stat label="Hours outdoors" value={Math.round(stats.outdoorHours)} hint="from logged durations" />
        <Stat label="Social activities" value={stats.socialCount} />
        <Stat label="Places visited" value={stats.places} />
        <Stat label="Spent" value={`$${Math.round(stats.totalSpend)}`} />
        <Stat label="Avg enjoyment" value={stats.avgEnjoyment != null ? `${stats.avgEnjoyment.toFixed(1)}★` : "—"} />
        <Stat label="Bucket list" value={`${stats.bucket.done}/${stats.bucket.total}`} hint="done" />
      </div>

      {stats.total > 0 && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-4">
            <h2 className="h2 mb-3">Favourite categories</h2>
            <ul className="space-y-2 text-sm">
              {stats.favouriteCategories.map((c) => (
                <li key={c.category} className="flex justify-between gap-2">
                  <span>
                    {CATEGORY_MAP[c.category].emoji} {CATEGORY_MAP[c.category].label}
                  </span>
                  <span className="text-muted">
                    {c.count}× {c.avgEnjoyment != null && `· ${c.avgEnjoyment.toFixed(1)}★`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-4">
            <h2 className="h2 mb-3">Last 12 months</h2>
            <div className="flex h-32 items-end gap-1" role="img" aria-label="Experiences per month">
              {stats.byMonth.map((m) => (
                <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t bg-brand" style={{ height: `${(m.count / maxMonth) * 100}%` }} title={`${m.month}: ${m.count}`} />
                  <span className="text-[10px] text-muted">{m.month.slice(5)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-4">
            <h2 className="h2 mb-3">By season</h2>
            <ul className="space-y-2 text-sm">
              {(Object.entries(stats.bySeason) as [string, number][]).map(([s, n]) => (
                <li key={s}>
                  <div className="flex justify-between capitalize">
                    <span>{s}</span>
                    <span className="text-muted">{n}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-surface2">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(n / maxSeason) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <Section title="Log">
        {w.history.length ? (
          <ul className="space-y-2">
            {w.history.map((h) => (
              <li key={h.id} className="card flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="flex gap-3">
                  {h.photos[0] && <img src={h.photos[0]} alt="" className="h-14 w-14 rounded-lg object-cover" />}
                  <div>
                    <div className="font-semibold">
                      {h.activityId && w.activitiesById.has(h.activityId) ? (
                        <Link href={`/activity/${encodeURIComponent(h.activityId)}`} className="hover:underline">
                          {h.title}
                        </Link>
                      ) : (
                        h.title
                      )}
                    </div>
                    <div className="text-xs text-muted">
                      {formatNzDate(h.date)}
                      {h.enjoyment && ` · ${"★".repeat(h.enjoyment)}`}
                      {h.people && ` · with ${h.people}`}
                      {h.actualCostNZD != null && ` · $${h.actualCostNZD}`}
                      {h.wouldRepeat && ` · again: ${h.wouldRepeat}`}
                    </div>
                    {h.notes && <p className="mt-1 text-sm">{h.notes}</p>}
                  </div>
                </div>
                <div className="flex gap-3 text-xs font-semibold">
                  <button className="text-brand" onClick={() => setEditing(h)}>
                    Edit
                  </button>
                  <button
                    className="text-bad"
                    onClick={async () => {
                      if (confirm("Delete this entry?")) await getDb().history.delete(h.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty emoji="📓" title="Nothing logged yet">
            Tap <strong>Done it</strong> on any activity, or log something you did off-app.
          </Empty>
        )}
      </Section>

      <LogExperienceSheet open={logOpen} onClose={() => setLogOpen(false)} />
      <LogExperienceSheet open={!!editing} onClose={() => setEditing(null)} existing={editing ?? undefined} activity={editing?.activityId ? w.activitiesById.get(editing.activityId) : null} />
    </div>
  );
}
