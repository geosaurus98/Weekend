"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { PlanStyle, PlannedActivity, WeekendPlan } from "@/lib/domain/types";
import { useWeekend } from "@/components/store";
import { Empty, Field, Section, Sheet, toast } from "@/components/ui";
import { Loading } from "@/components/Loading";
import { newEmptyPlan } from "@/components/AddToPlanSheet";
import { PLAN_STYLES, autoPlan, planTotalCost, validatePlan } from "@/lib/planner/planner";
import { planToIcs } from "@/lib/planner/ics";
import { savePlan } from "@/lib/db/repo";
import { getDb } from "@/lib/db/database";
import { recommend } from "@/lib/engine/recommend";
import { addDays, formatNzDate, formatNzLongDate, fromNzLocal, nzDate, nzTime, upcomingFriday } from "@/lib/time/nz";
import { newId } from "@/lib/util/id";
import { CATEGORY_MAP } from "@/lib/data/categories";

const KIND_ICON: Record<PlannedActivity["kind"], string> = { activity: "⭐", meal: "🍽️", rest: "🛋️", travel: "🚗", custom: "📌" };

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PlanPage() {
  const w = useWeekend();
  const [friday, setFriday] = useState(() => upcomingFriday(nzDate()));
  const [style, setStyle] = useState<PlanStyle>("balanced");
  const [budget, setBudget] = useState(150);
  const [draft, setDraft] = useState<WeekendPlan | null>(null);
  const [editing, setEditing] = useState<PlannedActivity | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const issues = useMemo(() => (draft ? validatePlan(draft, w.activitiesById, w.engineContext()) : []), [draft, w]);

  if (!w.ready) return <Loading />;

  function generate() {
    const keep = draft?.items.filter((i) => i.locked && i.start >= fromNzLocal(friday).toISOString() && i.start < fromNzLocal(addDays(friday, 3)).toISOString()) ?? [];
    const p = autoPlan({ friday, style, budgetNZD: budget, base: w.baseRequest(), activities: w.activities, ctx: w.engineContext({ seed: Date.now() % 100000 }), keep });
    setDraft(draft && draft.startDate === friday ? { ...p, id: draft.id, title: draft.title, createdAt: draft.createdAt } : p);
  }

  function update(items: PlannedActivity[]) {
    if (!draft) return;
    setDraft({ ...draft, items: [...items].sort((a, b) => a.start.localeCompare(b.start)) });
  }

  function swap(item: PlannedActivity) {
    if (!draft) return;
    const date = nzDate(item.start);
    const used = new Set(draft.items.map((i) => i.activityId));
    const req = { ...w.baseRequest(), date, endDate: undefined, startTime: nzTime(new Date(new Date(item.start).getTime() - 60 * 60000)), endTime: nzTime(new Date(new Date(item.end).getTime() + 60 * 60000)), maxBudget: 1000, strictBudget: false };
    const alt = recommend(w.activities, req, w.engineContext({ seed: Date.now() % 9999 }), { limit: 10 }).results.find((r) => !used.has(r.activity.id));
    if (!alt?.slot) return toast("No alternative fits that slot");
    const cost = alt.totalCostEstimate ? Math.round((alt.totalCostEstimate.min + alt.totalCostEstimate.max) / 2) : null;
    update(draft.items.map((i) => (i.id === item.id ? { ...i, activityId: alt.activity.id, title: alt.activity.name, start: alt.slot!.start, end: alt.slot!.end, costNZD: cost, notes: alt.reasons.map((r) => r.text).slice(0, 2).join(" · ") } : i)));
  }

  const days = draft ? [...new Set(draft.items.map((i) => nzDate(i.start)))].sort() : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Plan a weekend</h1>
          <p className="text-muted">Generate a full weekend that respects travel, hours, budget, energy and rest — then tweak it.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/find" className="btn-ghost">🔎 Find</Link>
          <Link href="/surprise" className="btn-ghost">🎲 Surprise</Link>
        </div>
      </div>

      <div className="card space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Weekend starting Friday">
            <input type="date" className="input" value={friday} onChange={(e) => setFriday(upcomingFriday(e.target.value))} />
          </Field>
          <Field label={`Total budget per person: $${budget}`}>
            <input type="range" min={0} max={800} step={10} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="w-full" aria-label="Total budget" />
          </Field>
          <div className="flex items-end">
            <button className="btn-primary w-full" onClick={generate}>
              ✨ {draft ? "Regenerate (keeps 🔒 items)" : "Generate plan"}
            </button>
          </div>
        </div>
        <div>
          <span className="label">Style</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {PLAN_STYLES.map((s) => (
              <button key={s.id} className={`rounded-xl border p-3 text-left text-sm transition ${style === s.id ? "border-brand bg-brand/10" : "border-line hover:bg-surface2"}`} aria-pressed={style === s.id} onClick={() => setStyle(s.id)}>
                <div className="text-xl" aria-hidden>
                  {s.emoji}
                </div>
                <div className="font-semibold">{s.label}</div>
                <div className="text-xs text-muted">{s.description}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {draft && (
        <Section
          title={
            <input className="w-full bg-transparent font-display text-lg font-bold outline-none" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label="Plan title" />
          }
          action={
            <div className="flex flex-wrap gap-2">
              <button className="btn-ghost btn-sm" onClick={() => setAddOpen(true)}>
                + Add item
              </button>
              <button className="btn-ghost btn-sm" onClick={() => download(`${draft.title.replace(/\W+/g, "-")}.ics`, planToIcs(draft, w.activitiesById), "text/calendar")}>
                📆 Export .ics
              </button>
              <button
                className="btn-primary btn-sm"
                onClick={async () => {
                  await savePlan(draft);
                  toast("Plan saved");
                }}
              >
                Save plan
              </button>
            </div>
          }
        >
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="pill bg-surface2 text-ink">Est. ${planTotalCost(draft)} / ${draft.budgetNZD ?? "—"} per person</span>
            <span className="pill bg-surface2 text-ink">{draft.items.filter((i) => i.kind === "activity").length} activities</span>
            <span className="pill bg-surface2 text-ink">{PLAN_STYLES.find((s) => s.id === draft.style)?.label}</span>
          </div>
          {issues.length > 0 && (
            <ul className="card space-y-1 p-4 text-sm" aria-label="Plan checks">
              {issues.map((i, k) => (
                <li key={k} className={i.severity === "error" ? "text-bad" : i.severity === "warning" ? "text-warn" : "text-muted"}>
                  {i.severity === "error" ? "⛔" : i.severity === "warning" ? "⚠️" : "ℹ️"} {i.message}
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-4 lg:grid-cols-3">
            {days.map((d) => (
              <div key={d} className="card p-4">
                <h3 className="mb-3 font-display font-bold">{formatNzLongDate(d)}</h3>
                <ol className="space-y-2">
                  {draft.items
                    .filter((i) => nzDate(i.start) === d)
                    .map((i) => {
                      const a = i.activityId ? w.activitiesById.get(i.activityId) : undefined;
                      const bad = issues.some((x) => x.itemId === i.id && x.severity !== "info");
                      return (
                        <li key={i.id} className={`rounded-xl border p-3 text-sm ${i.kind === "travel" ? "border-dashed border-line text-muted" : bad ? "border-warn" : "border-line"} ${i.kind === "rest" ? "bg-surface2" : ""}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs text-muted">
                                {nzTime(i.start)}–{nzTime(i.end)}
                              </div>
                              <div className="font-semibold">
                                {KIND_ICON[i.kind]} {a ? <Link href={`/activity/${encodeURIComponent(a.id)}`} className="hover:underline">{i.title}</Link> : i.title} {i.locked && <span title="Locked — kept when regenerating">🔒</span>}
                              </div>
                              {a && <div className="text-xs text-muted">{CATEGORY_MAP[a.categories[0]!].label} · {a.location.region}{i.costNZD != null ? ` · ~$${i.costNZD}` : ""}</div>}
                              {i.notes && <div className="text-xs text-muted">{i.notes}</div>}
                            </div>
                            {i.kind !== "travel" && (
                              <div className="flex shrink-0 flex-col gap-1">
                                <button className="text-xs font-semibold text-brand" onClick={() => setEditing(i)}>
                                  Edit
                                </button>
                                {i.kind === "activity" && (
                                  <button className="text-xs font-semibold text-brand" onClick={() => swap(i)}>
                                    Swap
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                </ol>
              </div>
            ))}
          </div>
          {!draft.items.length && <Empty emoji="📭" title="Nothing fitted">Try a bigger budget, a different style, or add items manually.</Empty>}
        </Section>
      )}

      <Section title="Saved plans">
        {w.plans.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {w.plans.map((p) => (
              <li key={p.id} className="card flex items-start justify-between gap-2 p-4">
                <button className="text-left" onClick={() => { setDraft(p); setFriday(p.startDate); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-xs text-muted">
                    {formatNzDate(p.startDate)} · {p.items.filter((i) => i.kind === "activity").length} activities · ~${planTotalCost(p)}
                  </div>
                </button>
                <button
                  className="text-xs text-bad"
                  aria-label={`Delete ${p.title}`}
                  onClick={async () => {
                    if (confirm(`Delete "${p.title}"?`)) await getDb().plans.delete(p.id);
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted">No saved plans yet.</p>
            {!draft && (
              <button className="btn-ghost btn-sm" onClick={() => setDraft(newEmptyPlan(friday))}>
                Start an empty plan
              </button>
            )}
          </div>
        )}
      </Section>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Edit item">
        {editing && draft && (
          <ItemEditor
            item={editing}
            onSave={(it) => {
              update(draft.items.map((x) => (x.id === it.id ? it : x)));
              setEditing(null);
            }}
            onDelete={() => {
              update(draft.items.filter((x) => x.id !== editing.id));
              setEditing(null);
            }}
          />
        )}
      </Sheet>
      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="Add an item">
        {draft && (
          <ItemEditor
            item={{ id: newId("pi"), activityId: null, title: "", start: fromNzLocal(addDays(draft.startDate, 1), "12:00").toISOString(), end: fromNzLocal(addDays(draft.startDate, 1), "13:00").toISOString(), kind: "custom", costNZD: null, notes: "", locked: true }}
            onSave={(it) => {
              update([...draft.items, it]);
              setAddOpen(false);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function ItemEditor({ item, onSave, onDelete }: { item: PlannedActivity; onSave: (i: PlannedActivity) => void; onDelete?: () => void }) {
  const [title, setTitle] = useState(item.title);
  const [date, setDate] = useState(nzDate(item.start));
  const [start, setStart] = useState(nzTime(item.start));
  const [end, setEnd] = useState(nzTime(item.end));
  const [kind, setKind] = useState(item.kind);
  const [cost, setCost] = useState(item.costNZD != null ? String(item.costNZD) : "");
  const [notes, setNotes] = useState(item.notes);
  const [locked, setLocked] = useState(item.locked);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const s = fromNzLocal(date, start);
        let en = fromNzLocal(date, end);
        if (en <= s) en = new Date(en.getTime() + 86400000);
        onSave({ ...item, title: title || "Untitled", start: s.toISOString(), end: en.toISOString(), kind, costNZD: cost === "" ? null : Number(cost), notes, locked });
      }}
    >
      <Field label="Title">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Date">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Start">
          <input type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="End">
          <input type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Type">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as PlannedActivity["kind"])}>
            <option value="activity">Activity</option>
            <option value="custom">Custom</option>
            <option value="meal">Meal</option>
            <option value="rest">Rest</option>
          </select>
        </Field>
        <Field label="Cost (NZD)">
          <input type="number" min={0} className="input" value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
      </div>
      <Field label="Notes">
        <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} /> Lock (keep when regenerating)
      </label>
      <div className="flex justify-between gap-2">
        {onDelete ? (
          <button type="button" className="btn-ghost text-bad" onClick={onDelete}>
            Remove
          </button>
        ) : (
          <span />
        )}
        <button className="btn-primary">Save</button>
      </div>
    </form>
  );
}
