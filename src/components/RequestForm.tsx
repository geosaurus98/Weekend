"use client";

import type { CategoryId, Location, RecommendationRequest } from "@/lib/domain/types";
import { CATEGORIES } from "@/lib/data/categories";
import { Field, Segmented, Toggle } from "./ui";
import { LocationPicker } from "./LocationPicker";

export function RequestForm({ value, onChange, compact }: { value: RecommendationRequest; onChange: (r: RecommendationRequest) => void; compact?: boolean }) {
  const set = <K extends keyof RecommendationRequest>(k: K, v: RecommendationRequest[K]) => onChange({ ...value, [k]: v });
  const toggleCat = (c: CategoryId) => set("categories", value.categories.includes(c) ? value.categories.filter((x) => x !== c) : [...value.categories, c]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Date">
          <input type="date" className="input" value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value, endDate: value.endDate && value.endDate < e.target.value ? e.target.value : value.endDate })} />
        </Field>
        <Field label="From">
          <input type="time" step={900} className="input" value={value.startTime} onChange={(e) => set("startTime", e.target.value)} />
        </Field>
        <Field label="Until">
          <input type="time" step={900} className="input" value={value.endTime} onChange={(e) => set("endTime", e.target.value)} />
        </Field>
        <Field label="End date (optional)">
          <input type="date" className="input" value={value.endDate ?? ""} min={value.date} onChange={(e) => set("endDate", e.target.value || undefined)} />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Max budget per person: $${value.maxBudget}`}>
          <input type="range" min={0} max={500} step={5} value={value.maxBudget} onChange={(e) => set("maxBudget", Number(e.target.value))} className="w-full" aria-label="Maximum budget" />
        </Field>
        <Field label={`Max travel (one way): ${value.maxTravelMinutes} min`}>
          <input type="range" min={5} max={300} step={5} value={value.maxTravelMinutes} onChange={(e) => set("maxTravelMinutes", Number(e.target.value))} className="w-full" aria-label="Maximum travel time" />
        </Field>
      </div>
      <Toggle label="Strict budget" help="Exclude anything that might cost more (including estimated fuel)" checked={value.strictBudget} onChange={(v) => set("strictBudget", v)} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="label">Energy</span>
          <Segmented
            label="Energy"
            value={value.energy}
            onChange={(v) => onChange({ ...value, energy: v, difficulty: { min: 1, max: v === "low" ? 2 : v === "medium" ? 4 : 5 } })}
            options={[
              { value: "low", label: "🪫 Low" },
              { value: "medium", label: "🔋 Medium" },
              { value: "high", label: "⚡ High" },
            ]}
          />
        </div>
        <div>
          <span className="label">Max difficulty: {value.difficulty.max}/5</span>
          <input type="range" min={1} max={5} value={value.difficulty.max} onChange={(e) => set("difficulty", { min: 1, max: Number(e.target.value) })} className="w-full" aria-label="Maximum difficulty" />
        </div>
        <div>
          <span className="label">Indoor or outdoor</span>
          <Segmented label="Indoor or outdoor" value={value.setting} onChange={(v) => set("setting", v)} options={[{ value: "any", label: "Either" }, { value: "outdoor", label: "🌳 Outdoor" }, { value: "indoor", label: "🏠 Indoor" }]} />
        </div>
        <div>
          <span className="label">Who with</span>
          <Segmented label="Who with" value={value.company} onChange={(v) => set("company", v)} options={[{ value: "solo", label: "Just me" }, { value: "partner", label: "Partner" }, { value: "friends", label: "Friends" }, { value: "group", label: "Group" }]} />
        </div>
        <div>
          <span className="label">Transport</span>
          <Segmented label="Transport" value={value.transport} onChange={(v) => set("transport", v)} options={[{ value: "car", label: "🚗 Car" }, { value: "public", label: "🚌 Bus" }, { value: "bike", label: "🚲 Bike" }, { value: "walk", label: "🚶 Walk" }]} />
        </div>
        <div>
          <span className="label">Familiar or new</span>
          <Segmented label="Familiar or new" value={value.novelty} onChange={(v) => set("novelty", v)} options={[{ value: "any", label: "Either" }, { value: "familiar", label: "Old favourites" }, { value: "new", label: "Something new" }]} />
        </div>
      </div>
      <Toggle label="I want to meet new people" checked={value.meetNewPeople} onChange={(v) => set("meetNewPeople", v)} />

      {!compact && (
        <>
          <div>
            <span className="label">Categories {value.categories.length > 0 && `(${value.categories.length})`}</span>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button key={c.id} type="button" className={`chip ${value.categories.includes(c.id) ? "chip-on" : ""}`} aria-pressed={value.categories.includes(c.id)} onClick={() => toggleCat(c.id)}>
                  {c.emoji} {c.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Starting from</span>
            <LocationPicker value={value.origin} onChange={(l: Location) => set("origin", l)} />
          </div>
        </>
      )}
    </div>
  );
}
