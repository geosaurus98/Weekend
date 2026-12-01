"use client";

import { useState } from "react";
import type { Recommendation } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { ActivityCard, FactorBreakdown } from "@/components/activity";
import { Empty, Field, Segmented } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { surprise } from "@/lib/engine/surprise";
import { addDays, formatHm, nzDate, nzTime, parseHm } from "@/lib/time/nz";

export default function SurprisePage() {
  const w = useWeekend();
  const [hours, setHours] = useState(3);
  const [budget, setBudget] = useState(40);
  const [adventure, setAdventure] = useState<"chill" | "some" | "wild">("some");
  const [radius, setRadius] = useState(60);
  const [company, setCompany] = useState<"solo" | "friends" | "meet">("solo");
  const [pick, setPick] = useState<{ rec: Recommendation | null; stretch: boolean; pool: number } | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const [spin, setSpin] = useState(0);

  if (!w.ready) return <Loading />;

  function roll() {
    const base = w.baseRequest();
    const now = Date.now();
    let date = nzDate(now);
    let start = Math.ceil(parseHm(nzTime(now)) / 15) * 15;
    if (start + hours * 60 > 23 * 60) {
      date = addDays(date, 1);
      start = 9 * 60;
    }
    const req = {
      ...base,
      date,
      endDate: undefined,
      startTime: formatHm(start),
      endTime: formatHm(Math.min(start + hours * 60, 23 * 60 + 59)),
      maxBudget: budget,
      strictBudget: true,
      maxTravelMinutes: radius,
      energy: adventure === "chill" ? ("low" as const) : adventure === "some" ? ("medium" as const) : ("high" as const),
      difficulty: { min: 1, max: adventure === "chill" ? 2 : adventure === "some" ? 4 : 5 },
      company: company === "friends" ? ("friends" as const) : ("solo" as const),
      meetNewPeople: company === "meet",
      categories: [],
    };
    const s = surprise(w.activities, req, w.engineContext(), { seed: now % 2147483647, stretch: adventure === "wild" ? 0.35 : 0.2, exclude: seen.slice(-8) });
    setPick({ rec: s.pick, stretch: s.stretch, pool: s.poolSize });
    if (s.pick) setSeen((x) => [...x, s.pick!.activity.id]);
    setSpin((x) => x + 1);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="text-center">
        <div className="text-5xl" aria-hidden>
          🎲
        </div>
        <h1 className="h1 mt-2">Surprise me</h1>
        <p className="text-muted">A random — but sensible — idea that fits your time, budget and radius. Sometimes a little outside your comfort zone.</p>
      </div>

      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <Field label={`Time available: ${hours} h`}>
          <input type="range" min={1} max={12} value={hours} onChange={(e) => setHours(Number(e.target.value))} className="w-full" aria-label="Time available" />
        </Field>
        <Field label={`Budget: $${budget}`}>
          <input type="range" min={0} max={300} step={5} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="w-full" aria-label="Budget" />
        </Field>
        <Field label={`Travel radius: ${radius} min`}>
          <input type="range" min={10} max={240} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="w-full" aria-label="Travel radius" />
        </Field>
        <div>
          <span className="label">Adventure level</span>
          <Segmented label="Adventure level" value={adventure} onChange={setAdventure} options={[{ value: "chill", label: "Chill" }, { value: "some", label: "Some" }, { value: "wild", label: "Bring it" }]} />
        </div>
        <div className="sm:col-span-2">
          <span className="label">Solo or social</span>
          <Segmented label="Solo or social" value={company} onChange={setCompany} options={[{ value: "solo", label: "Solo" }, { value: "friends", label: "With friends" }, { value: "meet", label: "Meet new people" }]} />
        </div>
        <button className="btn-primary sm:col-span-2" onClick={roll}>
          {pick ? "🎲 Roll again" : "🎲 Surprise me"}
        </button>
      </div>

      {pick && (
        <div key={spin} className="space-y-3 motion-safe:animate-[fadeIn_.3s_ease-out]">
          {pick.rec ? (
            <>
              {pick.stretch && <p className="text-center text-sm font-semibold text-accent">✨ Wildcard — a bit outside your usual interests</p>}
              <ActivityCard a={pick.rec.activity} rec={pick.rec} />
              <details className="card p-4">
                <summary className="cursor-pointer text-sm font-semibold">Why this? (picked from {pick.pool} options that fit)</summary>
                <div className="mt-3">
                  <FactorBreakdown rec={pick.rec} />
                </div>
              </details>
            </>
          ) : (
            <Empty emoji="🙃" title="Nothing fits">
              Try more time, a bigger budget or a wider radius.
            </Empty>
          )}
        </div>
      )}
    </div>
  );
}
