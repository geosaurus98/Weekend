"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Activity, CategoryId } from "@/lib/domain/types";
import { useHomeWeather, useWeekend } from "@/components/store";
import { ActivityCard } from "@/components/activity";
import { WeatherPanel } from "@/components/WeatherPanel";
import { Empty, Section } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { CATEGORIES } from "@/lib/data/categories";
import { recommend } from "@/lib/engine/recommend";
import { PRESETS } from "@/lib/engine/presets";
import { COLLECTIONS, collectionItems } from "@/lib/engine/collections";
import { bucketAlignment } from "@/lib/engine/bucket-match";
import { addDays, formatNzLongDate, fromNzLocal, nzDate, nzTime, seasonOf, upcomingFriday } from "@/lib/time/nz";
import { badWeatherLevel } from "@/lib/weather/suitability";
import { estimateTravel } from "@/lib/geo/distance";

type SettingFilter = "any" | "indoor" | "outdoor";

export default function DiscoverPage() {
  const w = useWeekend();
  const { snapshot } = useHomeWeather();
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<CategoryId[]>([]);
  const [setting, setSetting] = useState<SettingFilter>("any");
  const [freeOnly, setFreeOnly] = useState(false);
  const [maxTravel, setMaxTravel] = useState(300);
  const [kind, setKind] = useState<"all" | "places" | "events">("all");
  const [showAll, setShowAll] = useState(false);

  const today = nzDate();
  const nowHour = Number(nzTime().slice(0, 2));

  const topPicks = useMemo(() => {
    if (!w.ready) return [];
    const base = w.baseRequest();
    const req = nowHour >= 20 ? { ...base, date: addDays(today, 1), startTime: "08:00", endTime: "21:00" } : base;
    return recommend(w.activities, req, w.engineContext(), { limit: 6 }).results;
  }, [w, today, nowHour]);

  useEffect(() => {
    if (topPicks.length) w.markShown(topPicks.slice(0, 3).map((r) => r.activity.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topPicks.map((r) => r.activity.id).join()]);

  const relevance = useMemo(() => {
    if (!w.ready) return new Map<string, number>();
    const broad = { ...w.baseRequest(), date: nowHour >= 18 ? addDays(today, 1) : today, startTime: "06:00", endTime: "23:30", strictBudget: false, maxBudget: 1000, maxTravelMinutes: 600, difficulty: { min: 1, max: 5 }, setting: "any" as const };
    const r = recommend(w.activities, broad, w.engineContext(), { raw: true });
    return new Map(r.results.map((x) => [x.activity.id, x.score]));
  }, [w, today, nowHour]);

  const friday = upcomingFriday(today);
  const weekendEvents = useMemo(() => {
    const s = fromNzLocal(friday, "00:00").getTime();
    const e = fromNzLocal(addDays(friday, 3), "00:00").getTime();
    return w.activities
      .filter((a) => a.kind === "event" && a.event?.start && a.event.status !== "cancelled")
      .filter((a) => {
        const t = new Date(a.event!.start!).getTime();
        return t >= Math.min(s, Date.now()) && t < e;
      })
      .sort((a, b) => a.event!.start!.localeCompare(b.event!.start!));
  }, [w.activities, friday]);

  const bucketMatches = useMemo(() => {
    if (!w.ready) return [];
    return w.bucket
      .map((b) => bucketAlignment(b, { date: addDays(friday, 1), budget: Math.max(w.prefs.defaults.maxBudget, 200), origin: w.prefs.home, maxTravelMinutes: Math.max(w.prefs.defaults.maxTravelMinutes, 180), weather: snapshot, activitiesById: w.activitiesById }))
      .filter((x) => x.aligned);
  }, [w, friday, snapshot]);

  const wet = snapshot ? badWeatherLevel(snapshot, new Date().toISOString(), fromNzLocal(today, "21:00").toISOString()) > 0.4 : false;
  const indoorPicks = useMemo(() => {
    if (!wet || !w.ready) return [];
    return recommend(w.activities, { ...w.baseRequest(), setting: "indoor" }, w.engineContext(), { limit: 3 }).results;
  }, [w, wet]);

  const feed = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return w.activities
      .filter((a) => (kind === "all" ? true : kind === "events" ? a.kind === "event" || a.kind === "recurring" : a.kind !== "event" && a.kind !== "recurring"))
      .filter((a) => !cats.length || a.categories.some((c) => cats.includes(c)))
      .filter((a) => setting === "any" || a.setting === setting || a.setting === "mixed")
      .filter((a) => !freeOnly || a.costNZD?.max === 0)
      .filter((a) => !ql || `${a.name} ${a.summary} ${a.location.name} ${a.location.region} ${a.tags.join(" ")}`.toLowerCase().includes(ql))
      .filter((a) => maxTravel >= 300 || estimateTravel(w.prefs.home, { ...a.location, driveMinutesFromChristchurch: a.driveMinutesFromChristchurch }).minutes <= maxTravel)
      .sort((a, b) => (relevance.get(b.id) ?? -1) - (relevance.get(a.id) ?? -1));
  }, [w.activities, w.prefs.home, q, cats, setting, freeOnly, maxTravel, kind, relevance]);

  if (!w.ready) return <Loading />;
  const season = seasonOf(today);
  const seasonal = COLLECTIONS.filter((c) => !c.season || c.season === season).slice(0, 8);

  return (
    <div className="space-y-8">
      <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
        <div className="flex flex-col justify-center gap-3">
          <p className="text-sm font-semibold text-brand">{formatNzLongDate(today)}</p>
          <h1 className="h1">{nowHour < 12 ? "Morning" : nowHour < 17 ? "Afternoon" : "Evening"}! What are we doing?</h1>
          <p className="max-w-xl text-muted">
            Ideas around {w.prefs.home.name} ranked for your time, budget, energy and the weather. Tap a preset for a quick answer.
          </p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <Link key={p.id} href={`/find?preset=${p.id}`} className="chip">
                <span aria-hidden>{p.emoji}</span> {p.label}
              </Link>
            ))}
          </div>
        </div>
        <WeatherPanel snapshot={snapshot} title={`Weather · ${w.prefs.home.name}`} compact />
      </div>

      {wet && indoorPicks.length > 0 && (
        <Section title="🌧️ Looks wet — try these instead">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {indoorPicks.map((r) => (
              <ActivityCard key={r.activity.id} a={r.activity} rec={r} compact />
            ))}
          </div>
        </Section>
      )}

      <Section title={nowHour >= 20 ? "Top picks for tomorrow" : "Top picks for the rest of today"} action={<Link href="/find" className="text-sm font-semibold text-brand">Customise →</Link>}>
        {topPicks.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {topPicks.map((r) => (
              <ActivityCard key={r.activity.id} a={r.activity} rec={r} />
            ))}
          </div>
        ) : (
          <Empty emoji="🌙" title="Nothing fits right now">
            It&apos;s late or your limits are tight. Try <Link className="font-semibold text-brand" href="/find?preset=relaxing-afternoon">tomorrow afternoon</Link> or <Link className="font-semibold text-brand" href="/plan">plan the weekend</Link>.
          </Empty>
        )}
      </Section>

      {bucketMatches.length > 0 && (
        <Section title="🎯 Bucket list — conditions line up this weekend">
          <div className="grid gap-3 sm:grid-cols-2">
            {bucketMatches.map((m) => (
              <Link key={m.item.id} href="/bucket" className="card block p-4 hover:bg-surface2">
                <div className="font-semibold">{m.item.name}</div>
                <div className="text-xs text-good">{m.reasons.join(" · ")}</div>
              </Link>
            ))}
          </div>
        </Section>
      )}

      <Section title="🎟️ This weekend's events" action={<Link href="/events" className="text-sm font-semibold text-brand">All events →</Link>}>
        {weekendEvents.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {weekendEvents.slice(0, 6).map((a) => (
              <ActivityCard key={a.id} a={a} compact />
            ))}
          </div>
        ) : (
          <Empty emoji="🎟️" title="No events loaded for this weekend">
            Connect an event source or import a calendar on the <Link className="font-semibold text-brand" href="/events">Events</Link> page.
          </Empty>
        )}
        {weekendEvents.some((e) => e.origin === "demo") && <p className="text-xs text-muted">Events marked [Demo] are fictional examples. Turn them off in Profile → Data.</p>}
      </Section>

      <Section title="🗂️ Collections" action={<Link href="/collections" className="text-sm font-semibold text-brand">All →</Link>}>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {seasonal.map((c) => (
            <Link key={c.id} href={`/collections#${c.id}`} className="card min-w-[200px] p-4 hover:bg-surface2">
              <div className="text-2xl" aria-hidden>
                {c.emoji}
              </div>
              <div className="font-semibold">{c.title}</div>
              <div className="text-xs text-muted">{collectionItems(c, w.activities).length} ideas</div>
            </Link>
          ))}
        </div>
      </Section>

      <Section title="🧭 Explore everything" action={<span className="text-xs text-muted">{feed.length} results</span>}>
        <div className="card space-y-3 p-4">
          <input className="input" placeholder="Search places, tracks, events…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search activities" />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Category filter">
            {CATEGORIES.map((c) => (
              <button key={c.id} className={`chip ${cats.includes(c.id) ? "chip-on" : ""}`} aria-pressed={cats.includes(c.id)} onClick={() => setCats((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}>
                {c.emoji} {c.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {(["all", "places", "events"] as const).map((k) => (
              <button key={k} className={`chip ${kind === k ? "chip-on" : ""}`} onClick={() => setKind(k)}>
                {k === "all" ? "All" : k === "places" ? "Places & tracks" : "Events"}
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-line" />
            {(["any", "outdoor", "indoor"] as const).map((s) => (
              <button key={s} className={`chip ${setting === s ? "chip-on" : ""}`} onClick={() => setSetting(s)}>
                {s === "any" ? "In or out" : s === "outdoor" ? "Outdoor" : "Indoor"}
              </button>
            ))}
            <button className={`chip ${freeOnly ? "chip-on" : ""}`} aria-pressed={freeOnly} onClick={() => setFreeOnly(!freeOnly)}>
              Free
            </button>
            <label className="flex items-center gap-2 text-xs text-muted">
              Travel ≤ {maxTravel >= 300 ? "any" : `${maxTravel} min`}
              <input type="range" min={15} max={300} step={15} value={maxTravel} onChange={(e) => setMaxTravel(Number(e.target.value))} aria-label="Maximum travel time" />
            </label>
            {(cats.length > 0 || q || setting !== "any" || freeOnly || maxTravel < 300 || kind !== "all") && (
              <button
                className="text-xs font-semibold text-brand"
                onClick={() => {
                  setCats([]);
                  setQ("");
                  setSetting("any");
                  setFreeOnly(false);
                  setMaxTravel(300);
                  setKind("all");
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
        {feed.length ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {(showAll ? feed : feed.slice(0, 24)).map((a: Activity) => (
                <ActivityCard key={a.id} a={a} compact />
              ))}
            </div>
            {!showAll && feed.length > 24 && (
              <div className="text-center">
                <button className="btn-ghost" onClick={() => setShowAll(true)}>
                  Show all {feed.length}
                </button>
              </div>
            )}
          </>
        ) : (
          <Empty emoji="🔍" title="No matches">
            Try fewer filters.
          </Empty>
        )}
        <p className="text-xs text-muted">
          Catalogue details are curated estimates (not live-verified). Always check linked official sources for track status, closures, hours and prices.
        </p>
      </Section>
    </div>
  );
}
