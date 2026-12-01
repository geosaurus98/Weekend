"use client";

import Link from "next/link";
import { useState } from "react";
import type { Activity, Confidence, Recommendation } from "@/lib/domain/types";
import { CATEGORY_MAP, GROUP_GRADIENTS } from "@/lib/data/categories";
import { CONFIDENCE_INFO, DIFFICULTY_LABEL, costText, durationText, fieldConfidence } from "@/lib/util/format";
import { formatMinutes, formatNzInstant, nzTime } from "@/lib/time/nz";
import { FACTOR_LABELS } from "@/lib/engine/weights";
import { addFeedback, toggleSaved, undoFeedback } from "@/lib/db/repo";
import { estimateTravel } from "@/lib/geo/distance";
import { useWeekend } from "./store";
import { toast } from "./ui";
import { LogExperienceSheet } from "./LogExperienceSheet";
import { ShareSheet } from "./ShareSheet";

export function ConfidenceBadge({ c, compact }: { c: Confidence; compact?: boolean }) {
  const info = CONFIDENCE_INFO[c];
  return (
    <span className={`pill ${info.tone}`} title={info.help}>
      {compact ? info.label : info.label}
    </span>
  );
}

export function ActivityArt({ a, className = "" }: { a: Activity; className?: string }) {
  const cat = CATEGORY_MAP[a.categories[0]!];
  const [from, to] = GROUP_GRADIENTS[cat.group];
  if (a.image)
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <img src={a.image.url} alt="" className="h-full w-full object-cover" />
        <span className="absolute bottom-1 right-2 text-[10px] text-white/80">{a.image.credit}</span>
      </div>
    );
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: `linear-gradient(135deg, ${from}, ${to})` }} aria-hidden>
      <svg viewBox="0 0 200 80" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-1/2 w-full opacity-30">
        <path d="M0 80 L40 35 L70 55 L110 15 L150 50 L175 35 L200 55 L200 80 Z" fill="white" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-4xl drop-shadow">{cat.emoji}</div>
    </div>
  );
}

export function ScoreRing({ score }: { score: number }) {
  const tone = score >= 75 ? "rgb(var(--good))" : score >= 55 ? "rgb(var(--warn))" : "rgb(var(--muted))";
  return (
    <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${tone} ${score * 3.6}deg, rgb(var(--surface2)) 0)` }} title={`Recommendation score ${score}/100`}>
      <div className="grid h-9 w-9 place-items-center rounded-full bg-surface text-sm font-bold">{score}</div>
    </div>
  );
}

export function Difficulty({ d }: { d: number | null }) {
  if (d == null) return <span className="text-muted">Difficulty ?</span>;
  return (
    <span title={DIFFICULTY_LABEL[d]} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={`h-1.5 w-2.5 rounded-full ${n <= d ? "bg-accent" : "bg-line"}`} />
      ))}
      <span className="sr-only">{DIFFICULTY_LABEL[d]}</span>
    </span>
  );
}

export function ActivityCard({ a, rec, compact }: { a: Activity; rec?: Recommendation; compact?: boolean }) {
  const { savedIds, prefs } = useWeekend();
  const saved = savedIds.has(a.id);
  const [logOpen, setLogOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const travel = rec?.travel ?? estimateTravel(prefs.home, { ...a.location, driveMinutesFromChristchurch: a.driveMinutesFromChristchurch }, "car");
  const cat = CATEGORY_MAP[a.categories[0]!];
  const costConf = fieldConfidence(a, "cost");

  return (
    <article className="card group flex flex-col overflow-hidden" data-testid="activity-card">
      <Link href={`/activity/${encodeURIComponent(a.id)}`} className="block">
        <ActivityArt a={a} className={compact ? "h-20" : "h-28"} />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              <span>
                {cat.emoji} {cat.label}
              </span>
              {a.kind === "recurring" && <span className="pill bg-surface2 text-ink normal-case">Recurring</span>}
              {a.kind === "event" && <span className="pill bg-surface2 text-ink normal-case">Event</span>}
              {(a.confidence === "demo" || a.confidence === "unknown") && <ConfidenceBadge c={a.confidence} />}
            </div>
            <Link href={`/activity/${encodeURIComponent(a.id)}`} className="font-display text-base font-bold leading-snug hover:underline">
              {a.name}
            </Link>
            <p className="mt-0.5 line-clamp-2 text-sm text-muted">{a.summary}</p>
          </div>
          {rec && <ScoreRing score={rec.score} />}
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted">
          <div>
            <dt className="sr-only">Location</dt>
            <dd className="truncate">📍 {a.location.region}</dd>
          </div>
          <div>
            <dt className="sr-only">Travel</dt>
            <dd title={`Approximate ${travel.method === "curated" ? "curated" : "estimated"} travel time`}>
              🚗 ~{formatMinutes(travel.minutes)} <span className="opacity-70">(approx.)</span>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Duration</dt>
            <dd>⏱️ {durationText(a.durationHours)}</dd>
          </div>
          <div>
            <dt className="sr-only">Cost per person</dt>
            <dd>
              💲 {costText(a.costNZD)}
              {costConf === "estimate" && a.costNZD && a.costNZD.max > 0 && <span className="opacity-70"> est.</span>}
            </dd>
          </div>
          <div className="flex items-center gap-1">
            <dt className="sr-only">Difficulty</dt>
            <dd className="flex items-center gap-1">
              💪 <Difficulty d={a.difficulty} />
            </dd>
          </div>
          <div>
            <dt className="sr-only">Social</dt>
            <dd>{a.social.meetNewPeople ? "👋 Meet people" : a.social.solo ? "🙂 Solo-friendly" : "👯 With others"}</dd>
          </div>
          {a.event?.start && (
            <div className="col-span-2 font-semibold text-ink">
              <dt className="sr-only">When</dt>
              <dd>🗓️ {formatNzInstant(a.event.start)}</dd>
            </div>
          )}
          {rec?.slot && !a.event?.start && (
            <div className="col-span-2">
              <dt className="sr-only">Suggested time</dt>
              <dd>
                🕒 Suggested {nzTime(rec.slot.start)}–{nzTime(rec.slot.end)}
              </dd>
            </div>
          )}
        </dl>

        {rec && (
          <ul className="space-y-0.5 text-xs" aria-label="Why it's recommended">
            {rec.reasons.slice(0, compact ? 2 : 3).map((r) => (
              <li key={r.text} className="flex gap-1.5">
                <span className="text-good" aria-hidden>
                  ✓
                </span>
                {r.text}
              </li>
            ))}
            {rec.cautions.slice(0, compact ? 1 : 2).map((r) => (
              <li key={r.text} className="flex gap-1.5 text-warn">
                <span aria-hidden>!</span>
                {r.text}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          <button
            className={`btn-sm btn ${saved ? "bg-accent/15 text-accent" : "btn-ghost"}`}
            aria-pressed={saved}
            onClick={async () => {
              const now = await toggleSaved(a.id);
              toast(now ? "Saved" : "Removed from saved");
            }}
          >
            {saved ? "♥ Saved" : "♡ Save"}
          </button>
          <button className="btn-ghost btn-sm" onClick={() => setLogOpen(true)}>
            ✓ Done it
          </button>
          <button className="btn-ghost btn-sm" onClick={() => setShareOpen(true)} aria-label={`Share ${a.name}`}>
            ↗ Share
          </button>
          {rec && (
            <button
              className="btn-ghost btn-sm ml-auto"
              title="Hide for 30 days (not treated as dislike)"
              onClick={async () => {
                await addFeedback(a.id, "dismissed");
                toast("Hidden for 30 days");
              }}
            >
              Not now
            </button>
          )}
        </div>
      </div>
      <LogExperienceSheet open={logOpen} onClose={() => setLogOpen(false)} activity={a} />
      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} activity={a} when={rec?.occurrenceStart ?? rec?.slot?.start} />
    </article>
  );
}

export function FactorBreakdown({ rec }: { rec: Recommendation }) {
  return (
    <div className="space-y-2">
      {rec.factors.map((f) => (
        <div key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-sm">
          <div>
            <div className="flex justify-between text-xs">
              <span>
                {FACTOR_LABELS[f.id]} {!f.known && <span className="text-warn">(unknown)</span>}
              </span>
              <span className="text-muted">{Math.round(f.weight)}%</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f.value * 100)} aria-label={FACTOR_LABELS[f.id]}>
              <div className={`h-full rounded-full ${f.known ? "bg-brand" : "bg-warn"}`} style={{ width: `${f.value * 100}%` }} />
            </div>
          </div>
          <span className="w-10 text-right text-xs font-semibold">+{(f.value * f.weight).toFixed(1)}</span>
        </div>
      ))}
      {rec.bonuses.map((b) => (
        <div key={b.label} className="flex justify-between text-xs">
          <span>Bonus: {b.label}</span>
          <span className="font-semibold">+{b.points}</span>
        </div>
      ))}
      <div className="flex justify-between border-t border-line pt-2 text-sm font-bold">
        <span>Score</span>
        <span>{rec.score}/100</span>
      </div>
    </div>
  );
}

export function MoreLikeThis({ id }: { id: string }) {
  const { feedback } = useWeekend();
  const on = feedback.some((f) => f.activityId === id && f.type === "more-like-this");
  return (
    <button
      className={`btn-sm btn ${on ? "bg-brand/15 text-brand" : "btn-ghost"}`}
      aria-pressed={on}
      onClick={async () => {
        if (on) await undoFeedback(id, "more-like-this");
        else await addFeedback(id, "more-like-this");
      }}
    >
      👍 More like this
    </button>
  );
}
