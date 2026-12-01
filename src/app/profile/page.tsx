"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { CategoryId, FactorId, UserPreferences } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { LocationPicker } from "@/components/LocationPicker";
import { Section, Segmented, Toggle, toast } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { CATEGORIES, CATEGORY_MAP } from "@/lib/data/categories";
import { DEFAULT_WEIGHTS, FACTOR_IDS, FACTOR_LABELS, normaliseWeights } from "@/lib/engine/weights";
import { learnCategoryAffinities } from "@/lib/engine/learning";
import { clearAllData, exportBackup, importBackup } from "@/lib/db/backup";
import { computeAnalytics } from "@/lib/engine/analytics";

const INTEREST_LABEL: Record<string, string> = { "-2": "Dislike", "-1": "Meh", "0": "Neutral", "1": "Like", "2": "Love" };

export default function ProfilePage() {
  const w = useWeekend();
  const p = w.prefs;
  const [tab, setTab] = useState<"prefs" | "interests" | "engine" | "data">("prefs");
  const learned = useMemo(() => learnCategoryAffinities({ history: w.history, feedback: w.feedback, saved: w.saved, preferences: p }, w.activitiesById), [w.history, w.feedback, w.saved, p, w.activitiesById]);
  const stats = useMemo(() => computeAnalytics(w.history, w.bucket), [w.history, w.bucket]);

  if (!w.ready) return <Loading />;
  const set = (patch: Partial<UserPreferences>) => void w.updatePrefs(patch);
  const setDefault = <K extends keyof UserPreferences["defaults"]>(k: K, v: UserPreferences["defaults"][K]) => set({ defaults: { ...p.defaults, [k]: v } });
  const norm = normaliseWeights(p.weights);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Profile</h1>
          <p className="text-muted">Everything here is stored only on this device.</p>
        </div>
        <Link href="/history" className="card flex items-center gap-3 px-4 py-2 hover:bg-surface2">
          <span className="text-2xl" aria-hidden>
            📓
          </span>
          <span className="text-sm">
            <span className="block font-semibold">History & stats</span>
            <span className="text-muted">
              {stats.total} logged · {stats.bucket.done} bucket-list done
            </span>
          </span>
        </Link>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {(
          [
            ["prefs", "Preferences"],
            ["interests", "Interests"],
            ["engine", "Recommendations"],
            ["data", "Data & sources"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? "chip-on" : ""}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === "prefs" && (
        <div className="space-y-6">
          <Section title="Home base">
            <div className="card p-4">
              <LocationPicker value={p.home} onChange={(home) => set({ home })} />
              <p className="mt-2 text-xs text-muted">Change this when travelling. Precise location is never required; device location (if you use it) is rounded to about 1 km.</p>
            </div>
          </Section>
          <Section title="Defaults for searches">
            <div className="card grid gap-4 p-4 sm:grid-cols-2">
              <label className="block">
                <span className="label">Usual budget: ${p.defaults.maxBudget}</span>
                <input type="range" min={0} max={500} step={5} value={p.defaults.maxBudget} onChange={(e) => setDefault("maxBudget", Number(e.target.value))} className="w-full" />
              </label>
              <label className="block">
                <span className="label">Usual max travel: {p.defaults.maxTravelMinutes} min</span>
                <input type="range" min={5} max={300} step={5} value={p.defaults.maxTravelMinutes} onChange={(e) => setDefault("maxTravelMinutes", Number(e.target.value))} className="w-full" />
              </label>
              <div>
                <span className="label">Transport</span>
                <Segmented label="Transport" value={p.defaults.transport} onChange={(v) => setDefault("transport", v)} options={[{ value: "car", label: "Car" }, { value: "public", label: "Bus" }, { value: "bike", label: "Bike" }, { value: "walk", label: "Walk" }]} />
              </div>
              <div>
                <span className="label">Usually with</span>
                <Segmented label="Usually with" value={p.defaults.company} onChange={(v) => setDefault("company", v)} options={[{ value: "solo", label: "Just me" }, { value: "partner", label: "Partner" }, { value: "friends", label: "Friends" }, { value: "group", label: "Group" }]} />
              </div>
              <div>
                <span className="label">Usual energy</span>
                <Segmented label="Usual energy" value={p.defaults.energy} onChange={(v) => setDefault("energy", v)} options={[{ value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }]} />
              </div>
              <div>
                <span className="label">Fitness level: {p.fitness}/5</span>
                <input type="range" min={1} max={5} value={p.fitness} onChange={(e) => set({ fitness: Number(e.target.value) })} className="w-full" aria-label="Fitness level" />
              </div>
              <Toggle label="Strict budget by default" checked={p.defaults.strictBudget} onChange={(v) => setDefault("strictBudget", v)} />
              <Toggle label="Prefer meeting new people" checked={p.defaults.meetNewPeople} onChange={(v) => setDefault("meetNewPeople", v)} />
            </div>
          </Section>
          <Section title="Appearance">
            <div className="card p-4">
              <Segmented label="Theme" value={p.theme} onChange={(v) => set({ theme: v })} options={[{ value: "system", label: "System" }, { value: "light", label: "☀️ Light" }, { value: "dark", label: "🌙 Dark" }]} />
            </div>
          </Section>
        </div>
      )}

      {tab === "interests" && (
        <div className="space-y-6">
          <Section title="How much do you enjoy…">
            <div className="card divide-y divide-line">
              {CATEGORIES.map((c) => {
                const v = p.interests[c.id] ?? 0;
                const curious = p.curious.includes(c.id);
                return (
                  <div key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2 sm:grid-cols-[200px_1fr_auto]">
                    <span className="text-sm font-medium">
                      {c.emoji} {c.label}
                    </span>
                    <label className="order-3 col-span-2 flex items-center gap-2 sm:order-none sm:col-span-1">
                      <input type="range" min={-2} max={2} step={0.5} value={v} onChange={(e) => set({ interests: { ...p.interests, [c.id]: Number(e.target.value) } })} className="w-full" aria-label={`Interest in ${c.label}`} />
                      <span className="w-16 text-right text-xs text-muted">{INTEREST_LABEL[String(Math.round(v))]}</span>
                    </label>
                    <button className={`chip ${curious ? "chip-on" : ""}`} aria-pressed={curious} onClick={() => set({ curious: curious ? p.curious.filter((x) => x !== c.id) : [...p.curious, c.id] })} title="Curious to try">
                      🤔 Curious
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted">&quot;Dislike&quot; hides a category unless you explicitly ask for it. Not doing something is never treated as disliking it.</p>
          </Section>
          <Section title="Hidden activities">
            <div className="card p-4 text-sm">
              {p.dislikedActivityIds.length || w.feedback.some((f) => f.type === "dismissed" || f.type === "not-interested") ? (
                <ul className="space-y-1">
                  {[...new Set([...p.dislikedActivityIds, ...w.feedback.filter((f) => f.type !== "shown" && f.type !== "more-like-this").map((f) => f.activityId)])].map((id) => (
                    <li key={id} className="flex justify-between">
                      <span>{w.activitiesById.get(id)?.name ?? id}</span>
                      <button
                        className="text-xs font-semibold text-brand"
                        onClick={async () => {
                          set({ dislikedActivityIds: p.dislikedActivityIds.filter((x) => x !== id) });
                          const { getDb } = await import("@/lib/db/database");
                          const rows = await getDb().feedback.where("activityId").equals(id).toArray();
                          await getDb().feedback.bulkDelete(rows.filter((r) => r.type === "dismissed" || r.type === "not-interested").map((r) => r.id));
                        }}
                      >
                        Unhide
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">Nothing hidden.</p>
              )}
            </div>
          </Section>
        </div>
      )}

      {tab === "engine" && (
        <div className="space-y-6">
          <Section title="Scoring weights" action={<button className="text-sm font-semibold text-brand" onClick={() => set({ weights: { ...DEFAULT_WEIGHTS } })}>Reset</button>}>
            <div className="card space-y-3 p-4">
              {FACTOR_IDS.map((id: FactorId) => (
                <label key={id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-sm sm:grid-cols-[220px_1fr_60px]">
                  <span>{FACTOR_LABELS[id]}</span>
                  <input type="range" min={0} max={50} value={p.weights[id] ?? 0} onChange={(e) => set({ weights: { ...p.weights, [id]: Number(e.target.value) } })} className="col-span-2 w-full sm:col-span-1" aria-label={`${FACTOR_LABELS[id]} weight`} />
                  <span className="text-right text-xs text-muted">{Math.round(norm[id])}%</span>
                </label>
              ))}
              <p className="text-xs text-muted">Weights are normalised to 100%. Hard limits (time, budget, travel, dates, daylight) are always applied first, whatever the weights.</p>
            </div>
          </Section>
          <Section title="Variety">
            <div className="card p-4">
              <label className="block text-sm">
                <span className="label">Diversity & freshness: {Math.round(p.diversity * 100)}%</span>
                <input type="range" min={0} max={1} step={0.05} value={p.diversity} onChange={(e) => set({ diversity: Number(e.target.value) })} className="w-full" />
              </label>
              <p className="text-xs text-muted">Higher values mix categories and rotate recently-shown ideas. 0% = strict score order.</p>
            </div>
          </Section>
          <Section title="What Weekend has learned">
            <div className="card space-y-3 p-4">
              <Toggle label="Learn from my feedback" help="Uses ratings, 'would repeat', saves, 'more like this' and 'not interested' only." checked={p.learningEnabled} onChange={(v) => set({ learningEnabled: v })} />
              {learned.size ? (
                <ul className="divide-y divide-line text-sm">
                  {[...learned.values()]
                    .sort((a, b) => Math.abs(b.adjustment) - Math.abs(a.adjustment))
                    .map((l) => (
                      <li key={l.category} className="grid grid-cols-[1fr_auto] gap-2 py-2 sm:grid-cols-[200px_1fr_auto]">
                        <span>
                          {CATEGORY_MAP[l.category].emoji} {CATEGORY_MAP[l.category].label}
                        </span>
                        <span className="text-xs text-muted">{l.evidence.join(" · ")}</span>
                        <span className="flex items-center gap-2">
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.1}
                            value={l.adjustment}
                            aria-label={`Learned adjustment for ${CATEGORY_MAP[l.category].label}`}
                            onChange={(e) => set({ learnedOverrides: { ...p.learnedOverrides, [l.category]: Number(e.target.value) } })}
                          />
                          <span className={`w-10 text-right text-xs font-semibold ${l.adjustment > 0 ? "text-good" : l.adjustment < 0 ? "text-bad" : ""}`}>
                            {l.adjustment > 0 ? "+" : ""}
                            {l.adjustment.toFixed(1)}
                          </span>
                          {p.learnedOverrides[l.category as CategoryId] != null && (
                            <button
                              className="text-xs text-brand"
                              onClick={() => {
                                const { [l.category]: _drop, ...rest } = p.learnedOverrides;
                                set({ learnedOverrides: rest });
                              }}
                            >
                              reset
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Nothing learned yet — rate a few experiences.</p>
              )}
            </div>
          </Section>
        </div>
      )}

      {tab === "data" && (
        <div className="space-y-6">
          <Section title="Backup & restore">
            <div className="card space-y-3 p-4 text-sm">
              <p className="text-muted">Export everything (preferences, saved, bucket list, history incl. photos, plans, your events) as a JSON file. Restore it on another device to move your data.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  className="btn-primary"
                  onClick={async () => {
                    const b = await exportBackup();
                    const blob = new Blob([JSON.stringify(b, null, 2)], { type: "application/json" });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `weekend-backup-${b.exportedAt.slice(0, 10)}.json`;
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  ⬇ Export backup
                </button>
                <label className="btn-ghost cursor-pointer">
                  ⬆ Restore (merge)
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const r = await importBackup(JSON.parse(await f.text()), "merge");
                        const total = Object.values(r.imported).reduce((a, b) => a + b, 0);
                        toast(`Restored ${total} records${r.rejected.length ? `, ${r.rejected.length} invalid skipped` : ""}`);
                        setTimeout(() => window.location.reload(), 800);
                      } catch (err) {
                        toast((err as Error).message);
                      }
                    }}
                  />
                </label>
                <button
                  className="btn-ghost text-bad"
                  onClick={async () => {
                    if (!confirm("Delete ALL your Weekend data on this device? Export a backup first if you want to keep it.")) return;
                    await clearAllData();
                    window.location.reload();
                  }}
                >
                  Delete all data
                </button>
              </div>
            </div>
          </Section>
          <Section title="Demo data">
            <div className="card p-4">
              <Toggle label="Show demo events" help="Fictional events (prefixed [Demo]) so you can try event features without API keys." checked={w.showDemoEvents} onChange={(v) => void w.setShowDemoEvents(v)} />
              <Toggle label="Use demo weather" help="Synthetic forecast for offline testing. Always labelled 'demo'. Never use for real decisions." checked={w.weatherStatus.demo} onChange={(v) => void w.setDemoWeather(v)} />
            </div>
          </Section>
          <Section title="Sources & privacy">
            <div className="card space-y-2 p-4 text-sm">
              <p>
                <strong>Weather:</strong> Open-Meteo (free, no key) via this app&apos;s server, with direct fallback. {w.weatherStatus.error && <span className="text-warn">Last error: {w.weatherStatus.error}</span>}
              </p>
              <p>
                <strong>Events:</strong> configured server-side (see <Link href="/events" className="text-brand underline">Events</Link>). API secrets never reach your browser.
              </p>
              <p>
                <strong>Map tiles:</strong> OpenStreetMap contributors.
              </p>
              <p>
                <strong>Catalogue:</strong> {w.activities.filter((a) => a.origin === "catalogue").length} curated estimates compiled Dec 2026 — not live-verified. Mark records verified after you check them.
              </p>
              <p className="text-muted">No accounts, no tracking, no ads. Your data lives in this browser&apos;s IndexedDB until you export or delete it.</p>
            </div>
          </Section>
        </div>
      )}
    </div>
  );
}
