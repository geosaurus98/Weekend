"use client";

import { useState } from "react";
import type { Activity, WeekendPlan } from "@/lib/domain/types";
import { savePlan } from "@/lib/db/repo";
import { addDays, formatNzDate, fromNzLocal, nzDate, upcomingFriday } from "@/lib/time/nz";
import { newId, nowIso } from "@/lib/util/id";
import { useWeekend } from "./store";
import { Field, Sheet, toast } from "./ui";

export function newEmptyPlan(friday: string): WeekendPlan {
  const now = nowIso();
  return { id: newId("plan"), title: `Weekend of ${formatNzDate(friday)}`, startDate: friday, endDate: addDays(friday, 2), style: "balanced", budgetNZD: null, items: [], notes: "", createdAt: now, updatedAt: now };
}

export function AddToPlanSheet({ open, onClose, activity }: { open: boolean; onClose: () => void; activity: Activity }) {
  const { plans } = useWeekend();
  const friday = upcomingFriday(nzDate());
  const defaultDate = activity.event?.start ? nzDate(activity.event.start) : addDays(friday, 1);
  const [planId, setPlanId] = useState<string>("__new");
  const [date, setDate] = useState(defaultDate);
  const [start, setStart] = useState(activity.event?.start ? new Date(activity.event.start).toLocaleTimeString("en-NZ", { timeZone: "Pacific/Auckland", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "10:00");
  const [hours, setHours] = useState(String(activity.durationHours?.min ?? 2));

  const upcoming = plans.filter((p) => p.endDate >= nzDate());

  return (
    <Sheet open={open} onClose={onClose} title="Add to a plan">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const plan = planId === "__new" ? newEmptyPlan(upcomingFriday(date)) : plans.find((p) => p.id === planId)!;
          const s = fromNzLocal(date, start);
          const end = new Date(s.getTime() + Number(hours) * 3600000);
          const cost = activity.costNZD ? Math.round((activity.costNZD.min + activity.costNZD.max) / 2) : null;
          const next: WeekendPlan = {
            ...plan,
            startDate: date < plan.startDate ? date : plan.startDate,
            endDate: date > plan.endDate ? date : plan.endDate,
            items: [...plan.items, { id: newId("pi"), activityId: activity.id, title: activity.name, start: s.toISOString(), end: end.toISOString(), kind: "activity" as const, costNZD: cost, notes: "", locked: true }].sort((a, b) => a.start.localeCompare(b.start)),
          };
          await savePlan(next);
          toast(`Added to "${next.title}"`);
          onClose();
        }}
      >
        <Field label="Plan">
          <select className="input" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="__new">New plan for that weekend</option>
            {upcoming.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({formatNzDate(p.startDate)})
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Date">
            <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Start">
            <input type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} required />
          </Field>
          <Field label="Hours">
            <input type="number" min={0.25} step={0.25} className="input" value={hours} onChange={(e) => setHours(e.target.value)} required />
          </Field>
        </div>
        <p className="text-xs text-muted">The planner will check travel, hours, weather and overlaps once it&apos;s in your plan.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary">Add</button>
        </div>
      </form>
    </Sheet>
  );
}
