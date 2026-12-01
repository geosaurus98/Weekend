"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { CategoryId } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { Loading } from "@/components/Loading";
import type { MapMarker } from "@/components/MapView";
import { CATEGORIES, CATEGORY_MAP, GROUP_GRADIENTS } from "@/lib/data/categories";
import { estimateTravel } from "@/lib/geo/distance";
import { recommend } from "@/lib/engine/recommend";
import { costText, durationText } from "@/lib/util/format";
import { formatMinutes, nzDate } from "@/lib/time/nz";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <Loading label="Loading map…" /> });

type Layer = "all" | "saved" | "bucket" | "done" | "events" | "trips";

function MapInner() {
  const w = useWeekend();
  const params = useSearchParams();
  const [layer, setLayer] = useState<Layer>((params.get("layer") as Layer) ?? "all");
  const [cats, setCats] = useState<CategoryId[]>([]);
  const [maxTravel, setMaxTravel] = useState(300);
  const [maxBudget, setMaxBudget] = useState(500);
  const [maxDiff, setMaxDiff] = useState(5);
  const [goodWeather, setGoodWeather] = useState(false);
  const [date, setDate] = useState(nzDate());
  const focus = params.get("focus");

  const weatherScore = useMemo(() => {
    if (!goodWeather || !w.ready) return null;
    const r = recommend(w.activities, { ...w.baseRequest(), date, startTime: "08:00", endTime: "20:00", strictBudget: false, maxBudget: 5000, maxTravelMinutes: 1000, difficulty: { min: 1, max: 5 }, setting: "any" }, w.engineContext(), { raw: true });
    return new Map(r.results.map((x) => [x.activity.id, x.factors.find((f) => f.id === "weather")!]));
  }, [goodWeather, w, date]);

  const markers = useMemo<MapMarker[]>(() => {
    const doneIds = new Set(w.history.map((h) => h.activityId).filter(Boolean) as string[]);
    const bucketIds = new Set(w.bucket.flatMap((b) => b.relatedActivityIds));
    const list = w.activities.filter((a) => {
      if (layer === "saved" && !w.savedIds.has(a.id)) return false;
      if (layer === "bucket" && !bucketIds.has(a.id)) return false;
      if (layer === "done" && !doneIds.has(a.id)) return false;
      if (layer === "events" && a.kind !== "event" && a.kind !== "recurring") return false;
      if (layer === "trips" && !a.categories.some((c) => c === "day-trip" || c === "getaway" || c === "road-trip")) return false;
      if (a.kind === "event" && a.event?.start && nzDate(a.event.start) !== date && layer !== "events") return false;
      if (cats.length && !a.categories.some((c) => cats.includes(c))) return false;
      if (a.costNZD && a.costNZD.min > maxBudget) return false;
      if ((a.difficulty ?? 1) > maxDiff) return false;
      if (maxTravel < 300) {
        const t = estimateTravel(w.prefs.home, { ...a.location, driveMinutesFromChristchurch: a.driveMinutesFromChristchurch });
        if (t.minutes > maxTravel) return false;
      }
      if (weatherScore) {
        const f = weatherScore.get(a.id);
        if (!f || !f.known || f.value < 0.7) return false;
      }
      return true;
    });
    const out: MapMarker[] = list.map((a) => {
      const cat = CATEGORY_MAP[a.categories[0]!];
      const t = estimateTravel(w.prefs.home, { ...a.location, driveMinutesFromChristchurch: a.driveMinutesFromChristchurch });
      const status = doneIds.has(a.id) ? " · ✓ done" : bucketIds.has(a.id) ? " · 🎯 bucket list" : w.savedIds.has(a.id) ? " · ♥ saved" : "";
      return {
        id: a.id,
        lat: a.location.lat,
        lon: a.location.lon,
        title: a.name,
        subtitle: `${cat.label} · ~${formatMinutes(t.minutes)} drive (approx.) · ${costText(a.costNZD)} · ${durationText(a.durationHours)}${status}`,
        emoji: doneIds.has(a.id) ? "✓" : cat.emoji,
        color: GROUP_GRADIENTS[cat.group][0],
        href: `/activity/${encodeURIComponent(a.id)}`,
        route: a.track?.route,
      };
    });
    if (layer === "bucket" || layer === "all") {
      for (const b of w.bucket) {
        if (b.location && !b.relatedActivityIds.length)
          out.push({ id: b.id, lat: b.location.lat, lon: b.location.lon, title: b.name, subtitle: `Bucket list · ${b.status}`, emoji: "🎯", color: "#b45309", href: "/bucket" });
      }
    }
    if (layer === "done" || layer === "all") {
      for (const h of w.history) {
        if (!h.activityId && h.lat != null && h.lon != null) out.push({ id: h.id, lat: h.lat, lon: h.lon, title: h.title, subtitle: `Done ${h.date}`, emoji: "✓", color: "#16804a", href: "/history" });
      }
    }
    return out;
  }, [w, layer, cats, maxTravel, maxBudget, maxDiff, weatherScore, date]);

  if (!w.ready) return <Loading />;

  return (
    <div className="-mx-4 -mt-4 grid md:-mx-8 md:-mt-6 lg:h-[calc(100dvh-57px)] lg:grid-cols-[340px_1fr]">
      <div className="space-y-4 overflow-y-auto border-b border-line p-4 lg:border-b-0 lg:border-r">
        <div>
          <h1 className="h1">Map</h1>
          <p className="text-xs text-muted">
            {markers.length} places · travel times are approximate road estimates, not routed. Pin locations are approximate.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All"],
              ["saved", "♥ Saved"],
              ["bucket", "🎯 Bucket list"],
              ["done", "✓ Done"],
              ["events", "🎟️ Events"],
              ["trips", "🗺️ Day trips"],
            ] as [Layer, string][]
          ).map(([k, l]) => (
            <button key={k} className={`chip ${layer === k ? "chip-on" : ""}`} onClick={() => setLayer(k)}>
              {l}
            </button>
          ))}
        </div>
        <details className="card p-3" open>
          <summary className="cursor-pointer text-sm font-semibold">Filters</summary>
          <div className="mt-3 space-y-3 text-sm">
            <label className="block">
              <span className="label">Date</span>
              <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Travel ≤ {maxTravel >= 300 ? "any" : `${maxTravel} min`}</span>
              <input type="range" min={15} max={300} step={15} value={maxTravel} onChange={(e) => setMaxTravel(Number(e.target.value))} className="w-full" />
            </label>
            <label className="block">
              <span className="label">Budget from ≤ ${maxBudget}</span>
              <input type="range" min={0} max={500} step={10} value={maxBudget} onChange={(e) => setMaxBudget(Number(e.target.value))} className="w-full" />
            </label>
            <label className="block">
              <span className="label">Difficulty ≤ {maxDiff}/5</span>
              <input type="range" min={1} max={5} value={maxDiff} onChange={(e) => setMaxDiff(Number(e.target.value))} className="w-full" />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={goodWeather} onChange={(e) => setGoodWeather(e.target.checked)} /> Only good forecast weather on this date
            </label>
            <div className="flex flex-wrap gap-1">
              {CATEGORIES.map((c) => (
                <button key={c.id} className={`chip ${cats.includes(c.id) ? "chip-on" : ""}`} onClick={() => setCats((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}>
                  {c.emoji} {c.label}
                </button>
              ))}
            </div>
          </div>
        </details>
        <ul className="hidden space-y-1 text-sm lg:block">
          {markers.slice(0, 60).map((m) => (
            <li key={m.id}>
              <Link href={m.href ?? "#"} className="block rounded-lg px-2 py-1 hover:bg-surface2">
                {m.emoji} {m.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="h-[65dvh] lg:h-full">
        <MapView markers={markers} home={w.prefs.home} focusId={focus} radiusKm={null} />
      </div>
    </div>
  );
}

export default function MapPage() {
  return (
    <Suspense fallback={<Loading />}>
      <MapInner />
    </Suspense>
  );
}
