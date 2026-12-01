"use client";

import { useState } from "react";
import type { Activity, CategoryId, CompletedExperience } from "@/lib/domain/types";
import { CATEGORIES } from "@/lib/data/categories";
import { logExperience } from "@/lib/db/repo";
import { nzDate } from "@/lib/time/nz";
import { Field, Segmented, Sheet, Stars, Toggle, toast } from "./ui";

/** Resize an image file to a small JPEG data URL so photos stay light in IndexedDB. */
async function resizeImage(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LogExperienceSheet({ open, onClose, activity, existing }: { open: boolean; onClose: () => void; activity?: Activity | null; existing?: CompletedExperience }) {
  return (
    <Sheet open={open} onClose={onClose} title={existing ? "Edit experience" : "Log an experience"}>
      <LogForm activity={activity ?? null} existing={existing} onDone={onClose} />
    </Sheet>
  );
}

function LogForm({ activity, existing, onDone }: { activity: Activity | null; existing?: CompletedExperience; onDone: () => void }) {
  const [title, setTitle] = useState(existing?.title ?? activity?.name ?? "");
  const [date, setDate] = useState(existing?.date ?? nzDate());
  const [enjoyment, setEnjoyment] = useState<number | null>(existing?.enjoyment ?? null);
  const [more, setMore] = useState(Boolean(existing));
  const [categories, setCategories] = useState<CategoryId[]>(existing?.categories ?? activity?.categories ?? []);
  const [cost, setCost] = useState(existing?.actualCostNZD?.toString() ?? "");
  const [hours, setHours] = useState(existing?.actualDurationHours?.toString() ?? "");
  const [people, setPeople] = useState(existing?.people ?? "");
  const [difficulty, setDifficulty] = useState<number | null>(existing?.difficulty ?? null);
  const [socialRating, setSocialRating] = useState<number | null>(existing?.socialRating ?? null);
  const [repeat, setRepeat] = useState<"yes" | "maybe" | "no" | "">(existing?.wouldRepeat ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [photos, setPhotos] = useState<string[]>(existing?.photos ?? []);
  const [outdoors, setOutdoors] = useState(existing?.outdoors ?? activity?.setting !== "indoor");
  const [social, setSocial] = useState(existing?.social ?? Boolean(activity?.social.meetNewPeople));
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await logExperience({
        id: existing?.id,
        createdAt: existing?.createdAt,
        activityId: existing?.activityId ?? activity?.id ?? null,
        title: title.trim(),
        date,
        categories,
        locationName: existing?.locationName ?? activity?.location.name ?? "",
        lat: existing?.lat ?? activity?.location.lat ?? null,
        lon: existing?.lon ?? activity?.location.lon ?? null,
        people,
        actualCostNZD: cost === "" ? null : Math.max(0, Number(cost)),
        actualDurationHours: hours === "" ? null : Math.max(0, Number(hours)),
        enjoyment,
        difficulty,
        socialRating,
        wouldRepeat: repeat || null,
        outdoors,
        social: social || people.trim().length > 0,
        photos,
        notes,
      });
      toast(existing ? "Updated" : "Logged — nice one!");
      onDone();
    } catch (err) {
      toast(`Couldn't save: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="What did you do?">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <div>
          <span className="label">Enjoyment</span>
          <Stars value={enjoyment} onChange={setEnjoyment} label="Enjoyment" />
        </div>
      </div>
      {!more ? (
        <button type="button" className="text-sm font-semibold text-brand" onClick={() => setMore(true)}>
          + Add more detail (optional)
        </button>
      ) : (
        <div className="space-y-4">
          {!activity && (
            <div>
              <span className="label">Categories</span>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button key={c.id} type="button" className={`chip ${categories.includes(c.id) ? "chip-on" : ""}`} onClick={() => setCategories((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}>
                    {c.emoji} {c.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Actual cost (NZD)">
              <input type="number" min={0} step="1" inputMode="decimal" className="input" value={cost} onChange={(e) => setCost(e.target.value)} />
            </Field>
            <Field label="Duration (hours)">
              <input type="number" min={0} step="0.25" inputMode="decimal" className="input" value={hours} onChange={(e) => setHours(e.target.value)} />
            </Field>
          </div>
          <Field label="Who with? (optional)" hint="Stored only on this device.">
            <input className="input" value={people} onChange={(e) => setPeople(e.target.value)} placeholder="e.g. Sam, Alex, tramping club" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="label">Physical difficulty</span>
              <Stars value={difficulty} onChange={setDifficulty} label="Physical difficulty" />
            </div>
            <div>
              <span className="label">Social experience</span>
              <Stars value={socialRating} onChange={setSocialRating} label="Social experience" />
            </div>
          </div>
          <div>
            <span className="label">Would you do it again?</span>
            <Segmented label="Would you do it again?" value={repeat || ("" as never)} onChange={(v) => setRepeat(v)} options={[{ value: "yes", label: "Yes" }, { value: "maybe", label: "Maybe" }, { value: "no", label: "No" }]} />
          </div>
          <Toggle label="Spent time outdoors" checked={outdoors} onChange={setOutdoors} />
          <Toggle label="Social activity" checked={social} onChange={setSocial} />
          <Field label="Notes">
            <textarea className="input min-h-[80px]" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div>
            <span className="label">Photos</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="text-sm"
              onChange={async (e) => {
                const files = [...(e.target.files ?? [])].slice(0, 6);
                const urls = await Promise.all(files.map((f) => resizeImage(f)));
                setPhotos((p) => [...p, ...urls].slice(0, 12));
              }}
            />
            {photos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {photos.map((p, i) => (
                  <button key={i} type="button" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} title="Remove photo">
                    <img src={p} alt={`Photo ${i + 1}`} className="h-16 w-16 rounded-lg object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={busy}>
          {existing ? "Save" : "Log it"}
        </button>
      </div>
    </form>
  );
}
