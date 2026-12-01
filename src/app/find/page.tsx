"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { RecommendationRequest } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { ActivityCard, FactorBreakdown } from "@/components/activity";
import { RequestForm } from "@/components/RequestForm";
import { Empty, Section, toast } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { PRESETS, PRESET_MAP } from "@/lib/engine/presets";
import { recommend } from "@/lib/engine/recommend";
import { formatMinutes } from "@/lib/time/nz";

function FindInner() {
  const w = useWeekend();
  const params = useSearchParams();
  const [req, setReq] = useState<RecommendationRequest | null>(null);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [showExcluded, setShowExcluded] = useState(false);
  const [explain, setExplain] = useState<string | null>(null);

  useEffect(() => {
    if (!w.ready || req) return;
    const base = w.baseRequest();
    const p = params.get("preset");
    const preset = p ? PRESET_MAP.get(p) : undefined;
    if (preset) {
      setReq(preset.apply(base, Date.now()));
      setActivePreset(preset.id);
      setShowForm(false);
    } else setReq(base);
  }, [w, params, req]);

  const result = useMemo(() => (req ? recommend(w.activities, req, w.engineContext(), { limit: 30 }) : null), [w, req]);

  if (!w.ready || !req || !result) return <Loading />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Find something to do</h1>
        <p className="text-muted">Pick a preset or tune the details. Hard limits (time, budget, travel) are applied before ranking.</p>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            className={`chip shrink-0 ${activePreset === p.id ? "chip-on" : ""}`}
            title={p.description}
            onClick={() => {
              setReq(p.apply(w.baseRequest(), Date.now()));
              setActivePreset(p.id);
            }}
          >
            <span aria-hidden>{p.emoji}</span> {p.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <div className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          <div className="card p-4">
            <button className="flex w-full items-center justify-between text-left font-semibold" onClick={() => setShowForm((s) => !s)} aria-expanded={showForm}>
              Your situation
              <span className="text-muted">{showForm ? "▲" : "▼"}</span>
            </button>
            {showForm && (
              <div className="mt-4">
                <RequestForm
                  value={req}
                  onChange={(r) => {
                    setReq(r);
                    setActivePreset(null);
                  }}
                />
                <button
                  className="btn-ghost btn-sm mt-4"
                  onClick={async () => {
                    await w.updatePrefs({
                      defaults: {
                        maxBudget: req.maxBudget,
                        strictBudget: req.strictBudget,
                        maxTravelMinutes: req.maxTravelMinutes,
                        energy: req.energy,
                        company: req.company,
                        meetNewPeople: req.meetNewPeople,
                        transport: req.transport,
                        setting: req.setting,
                        novelty: req.novelty,
                      },
                    });
                    toast("Saved as your defaults");
                  }}
                >
                  Save as my defaults
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <Section title={`${result.results.length} ideas`} action={<span className="text-xs text-muted">{formatMinutes(result.window.minutes)} window · {result.excluded.length} excluded</span>}>
            {result.results.length ? (
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {result.results.map((r) => (
                  <div key={r.activity.id} className="space-y-1">
                    <ActivityCard a={r.activity} rec={r} />
                    <button className="text-xs font-semibold text-brand" onClick={() => setExplain(explain === r.activity.id ? null : r.activity.id)} aria-expanded={explain === r.activity.id}>
                      {explain === r.activity.id ? "Hide score breakdown" : "How was this scored?"}
                    </button>
                    {explain === r.activity.id && (
                      <div className="card p-4">
                        <FactorBreakdown rec={r} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <Empty emoji="🤷" title="Nothing fits those limits">
                Try a longer window, a bigger budget or travel radius, or a different date. The excluded list below shows why.
              </Empty>
            )}
          </Section>
          <div>
            <button className="text-sm font-semibold text-brand" onClick={() => setShowExcluded((s) => !s)} aria-expanded={showExcluded}>
              {showExcluded ? "Hide" : "Show"} why {result.excluded.length} options were excluded
            </button>
            {showExcluded && (
              <ul className="card mt-2 divide-y divide-line text-sm">
                {result.excluded.map((e) => (
                  <li key={e.activity.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                    <span className="font-medium">{e.activity.name}</span>
                    <span className="text-muted">{e.reasons.join(" · ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FindPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FindInner />
    </Suspense>
  );
}
