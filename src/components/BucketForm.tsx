"use client";

import { useState } from "react";
import type { BucketListItem, BucketListItemInput, CategoryId, Season } from "@/lib/domain/types";
import { CATEGORIES } from "@/lib/data/categories";
import { upsertBucketItem } from "@/lib/db/repo";
import { Field, toast } from "./ui";

type Init = Partial<BucketListItemInput>;

const TYPES: { value: BucketListItem["type"]; label: string }[] = [
  { value: "activity", label: "Activity" },
  { value: "place", label: "Place" },
  { value: "adventure", label: "Adventure" },
  { value: "skill", label: "Skill to learn" },
  { value: "event", label: "Event" },
  { value: "travel", label: "Travel destination" },
  { value: "challenge", label: "Personal challenge" },
  { value: "social", label: "Social experience" },
];
const SEASONS: Season[] = ["summer", "autumn", "winter", "spring"];

export function BucketForm({ initial = {}, existing, onDone }: { initial?: Init; existing?: BucketListItem; onDone: () => void }) {
  const src = existing ?? initial;
  const [name, setName] = useState(src.name ?? "");
  const [description, setDescription] = useState(src.description ?? "");
  const [type, setType] = useState<BucketListItem["type"]>(src.type ?? "activity");
  const [category, setCategory] = useState<CategoryId | "">(src.category ?? "");
  const [priority, setPriority] = useState<BucketListItem["priority"]>(src.priority ?? "medium");
  const [cost, setCost] = useState(src.estimatedCostNZD != null ? String(src.estimatedCostNZD) : "");
  const [duration, setDuration] = useState(src.estimatedDurationHours != null ? String(src.estimatedDurationHours) : "");
  const [seasons, setSeasons] = useState<Season[]>(src.preferredSeasons ?? []);
  const [idealWeather, setIdealWeather] = useState<BucketListItem["idealWeather"]>(src.idealWeather ?? "any");
  const [requirements, setRequirements] = useState(src.requirements ?? "");
  const [targetDate, setTargetDate] = useState(src.targetDate ?? "");
  const [notes, setNotes] = useState(src.notes ?? "");

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        await upsertBucketItem({
          id: existing?.id,
          createdAt: existing?.createdAt,
          status: existing?.status ?? "idea",
          completedAt: existing?.completedAt ?? null,
          relatedActivityIds: src.relatedActivityIds ?? [],
          location: src.location ?? null,
          name: name.trim(),
          description,
          type,
          category: category || null,
          priority,
          estimatedCostNZD: cost === "" ? null : Number(cost),
          estimatedDurationHours: duration === "" ? null : Number(duration),
          preferredSeasons: seasons,
          idealWeather,
          requirements,
          targetDate: targetDate || null,
          notes,
        });
        toast(existing ? "Updated" : "Added to your bucket list");
        onDone();
      }}
    >
      <Field label="Name">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label="Description">
        <textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select className="input" value={type} onChange={(e) => setType(e.target.value as BucketListItem["type"])}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
            <option value="">—</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority">
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as BucketListItem["priority"])}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </Field>
        <Field label="Target date">
          <input type="date" className="input" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        </Field>
        <Field label="Est. cost (NZD)">
          <input type="number" min={0} className="input" value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
        <Field label="Est. duration (hours)">
          <input type="number" min={0} step="0.5" className="input" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </Field>
      </div>
      <div>
        <span className="label">Preferred season</span>
        <div className="flex flex-wrap gap-1.5">
          {SEASONS.map((s) => (
            <button key={s} type="button" className={`chip capitalize ${seasons.includes(s) ? "chip-on" : ""}`} onClick={() => setSeasons((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <Field label="Ideal weather">
        <select className="input" value={idealWeather} onChange={(e) => setIdealWeather(e.target.value as BucketListItem["idealWeather"])}>
          <option value="any">Any</option>
          <option value="dry">Dry</option>
          <option value="clear">Clear skies</option>
          <option value="calm">Calm (low wind)</option>
          <option value="snow">Snow</option>
        </select>
      </Field>
      <Field label="Requirements">
        <input className="input" value={requirements} onChange={(e) => setRequirements(e.target.value)} placeholder="e.g. Fit enough for 1,000 m climb, booking, gear" />
      </Field>
      <Field label="Notes">
        <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button className="btn-primary" type="submit">
          {existing ? "Save" : "Add"}
        </button>
      </div>
    </form>
  );
}
