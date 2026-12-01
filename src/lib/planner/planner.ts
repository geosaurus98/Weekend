/**
 * Weekend planner: builds a full weekend from the recommendation engine,
 * respecting travel, hours, budget, energy, meals and rest — then validates
 * any (possibly hand-edited) plan for conflicts.
 */
import type {
  Activity,
  PlanStyle,
  PlannedActivity,
  Recommendation,
  RecommendationRequest,
  WeekendPlan,
} from "../domain/types";
import type { EngineContext } from "../engine/context";
import { recommend } from "../engine/recommend";
import { estimateTravel } from "../geo/distance";
import { formatMinutes, fromNzLocal, nzDate, nzTime, weekdayOf } from "../time/nz";
import { newId, nowIso } from "../util/id";
import { assessWeather } from "../weather/suitability";
import { openIntervals } from "../engine/occurrence";
import { WEEKEND_SLOTS, slotDate, type SlotDef, type SlotId } from "./slots";

export const PLAN_STYLES: { id: PlanStyle; label: string; emoji: string; description: string }[] = [
  { id: "balanced", label: "Balanced", emoji: "⚖️", description: "A bit of everything, with downtime" },
  { id: "adventure", label: "Adventure", emoji: "🏔️", description: "Big outdoor days" },
  { id: "social", label: "Social", emoji: "🎉", description: "Friends and new people" },
  { id: "relaxing", label: "Relaxing", emoji: "🛀", description: "Gentle, restorative, lots of rest" },
  { id: "budget", label: "Budget-friendly", emoji: "💰", description: "Free and cheap" },
  { id: "productive", label: "Productive", emoji: "🛠️", description: "Learn, build, volunteer" },
  { id: "explore", label: "Explore somewhere new", emoji: "🧭", description: "New places, further afield" },
];

interface StyleConfig {
  slots: SlotId[];
  restSlots: SlotId[];
  fullDay: boolean;
  tweak: (r: RecommendationRequest) => RecommendationRequest;
  bias: (rec: Recommendation) => number;
}

const STYLE: Record<PlanStyle, StyleConfig> = {
  balanced: {
    slots: ["fri-evening", "sat-morning", "sat-afternoon", "sat-evening", "sun-morning", "sun-afternoon"],
    restSlots: ["sun-evening"],
    fullDay: false,
    tweak: (r) => r,
    bias: () => 0,
  },
  adventure: {
    slots: ["fri-evening", "sat-morning", "sat-evening", "sun-morning", "sun-afternoon"],
    restSlots: ["sun-evening"],
    fullDay: true,
    tweak: (r) => ({ ...r, energy: "high", difficulty: { min: 1, max: 5 }, maxTravelMinutes: Math.max(r.maxTravelMinutes, 150) }),
    bias: (x) => (x.activity.setting !== "indoor" ? 8 : -6) + ((x.activity.difficulty ?? 2) >= 3 ? 6 : 0),
  },
  social: {
    slots: ["fri-evening", "sat-morning", "sat-afternoon", "sat-evening", "sun-morning", "sun-afternoon"],
    restSlots: ["sun-evening"],
    fullDay: false,
    tweak: (r) => ({ ...r, meetNewPeople: true }),
    bias: (x) => (x.activity.social.meetNewPeople ? 10 : 0) + (x.activity.social.groups ? 4 : 0),
  },
  relaxing: {
    slots: ["sat-morning", "sat-afternoon", "sun-afternoon"],
    restSlots: ["fri-evening", "sat-evening", "sun-morning", "sun-evening"],
    fullDay: false,
    tweak: (r) => ({ ...r, energy: "low", difficulty: { min: 1, max: 2 }, maxTravelMinutes: Math.min(r.maxTravelMinutes, 60) }),
    bias: (x) => (x.activity.categories.includes("relaxing") ? 10 : 0),
  },
  budget: {
    slots: ["fri-evening", "sat-morning", "sat-afternoon", "sun-morning", "sun-afternoon"],
    restSlots: ["sat-evening", "sun-evening"],
    fullDay: false,
    tweak: (r) => ({ ...r, maxTravelMinutes: Math.min(r.maxTravelMinutes, 45) }),
    bias: (x) => (x.totalCostEstimate && x.totalCostEstimate.max <= 5 ? 12 : x.totalCostEstimate && x.totalCostEstimate.max <= 20 ? 5 : -5),
  },
  productive: {
    slots: ["sat-morning", "sat-afternoon", "sun-morning", "sun-afternoon"],
    restSlots: ["fri-evening", "sat-evening", "sun-evening"],
    fullDay: false,
    tweak: (r) => r,
    bias: (x) => (x.activity.categories.some((c) => c === "tech" || c === "workshops" || c === "volunteering" || c === "fitness") ? 14 : 0),
  },
  explore: {
    slots: ["sat-morning", "sat-evening", "sun-morning", "sun-afternoon"],
    restSlots: ["fri-evening", "sun-evening"],
    fullDay: true,
    tweak: (r) => ({ ...r, novelty: "new", maxTravelMinutes: Math.max(r.maxTravelMinutes, 180) }),
    bias: (x) => Math.min(12, x.travel.minutes / 10) + (x.factors.find((f) => f.id === "novelty")!.value >= 0.8 ? 6 : 0),
  },
};

export interface AutoPlanInput {
  friday: string;
  style: PlanStyle;
  budgetNZD: number;
  base: RecommendationRequest;
  activities: Activity[];
  ctx: EngineContext;
  /** Items to keep in place (e.g. locked manual entries). */
  keep?: PlannedActivity[];
}

const MIN = 60000;

function overlaps(a: { start: string; end: string }, b: { start: string; end: string }) {
  return new Date(a.start) < new Date(b.end) && new Date(b.start) < new Date(a.end);
}

export function autoPlan(input: AutoPlanInput): WeekendPlan {
  const cfg = STYLE[input.style];
  const items: PlannedActivity[] = [...(input.keep ?? [])];
  const used = new Set(items.map((i) => i.activityId).filter(Boolean) as string[]);
  const usedPrimary = new Map<string, number>();
  let spent = items.reduce((a, i) => a + (i.costNZD ?? 0), 0);
  let lastHard = false;

  const slotsToFill: { slot: SlotDef; fullDay?: boolean }[] = [];
  for (const s of WEEKEND_SLOTS) {
    if (!cfg.slots.includes(s.id)) continue;
    if (cfg.fullDay && s.id === "sat-morning") {
      slotsToFill.push({ slot: { ...s, id: "sat-morning", label: "Saturday (full day)", end: "17:45" }, fullDay: true });
      continue;
    }
    slotsToFill.push({ slot: s });
  }

  for (const { slot, fullDay } of slotsToFill) {
    const date = slotDate(input.friday, slot);
    const window = { start: fromNzLocal(date, slot.start).toISOString(), end: fromNzLocal(date, slot.end).toISOString() };
    if (items.some((i) => i.kind !== "meal" && overlaps(i, window))) continue;

    let req: RecommendationRequest = cfg.tweak({
      ...input.base,
      date,
      endDate: undefined,
      startTime: slot.start,
      endTime: slot.end,
      maxBudget: Math.max(0, input.budgetNZD - spent),
      strictBudget: true,
      categories: input.base.categories,
    });
    if (lastHard) req = { ...req, energy: "low", difficulty: { min: 1, max: 2 } };

    const { results } = recommend(input.activities, req, { ...input.ctx, seed: (input.ctx.seed ?? 1) + slot.id.length }, { raw: true });
    const candidates = results
      .filter((r) => !used.has(r.activity.id))
      // Budget conservatively: the upper estimate must fit what's left.
      .filter((r) => !r.totalCostEstimate || r.totalCostEstimate.max <= input.budgetNZD - spent)
      .filter((r) => (fullDay ? (r.activity.durationHours?.min ?? 0) >= 3 : true))
      .map((r) => ({
        r,
        v: r.score + cfg.bias(r) - 10 * (usedPrimary.get(r.activity.categories[0]!) ?? 0),
      }))
      .sort((a, b) => b.v - a.v);
    const best = candidates[0]?.r;
    if (!best || !best.slot) continue;

    const travelMin = best.travel.minutes;
    const actStart = best.slot.start;
    const actEnd = best.slot.end;
    if (travelMin >= 10) {
      items.push({
        id: newId("pi"),
        activityId: null,
        title: `Travel to ${best.activity.location.name}`,
        start: new Date(new Date(actStart).getTime() - travelMin * MIN).toISOString(),
        end: actStart,
        kind: "travel",
        costNZD: null,
        notes: `~${formatMinutes(travelMin)} (approximate)`,
        locked: false,
      });
    }
    const cost = best.totalCostEstimate ? Math.round((best.totalCostEstimate.min + best.totalCostEstimate.max) / 2) : null;
    items.push({
      id: newId("pi"),
      activityId: best.activity.id,
      title: best.activity.name,
      start: actStart,
      end: actEnd,
      kind: "activity",
      costNZD: cost,
      notes: best.reasons.map((x) => x.text).slice(0, 2).join(" · "),
      locked: false,
    });
    if (travelMin >= 10) {
      items.push({
        id: newId("pi"),
        activityId: null,
        title: "Travel home",
        start: actEnd,
        end: new Date(new Date(actEnd).getTime() + travelMin * MIN).toISOString(),
        kind: "travel",
        costNZD: null,
        notes: "",
        locked: false,
      });
    }
    used.add(best.activity.id);
    const p = best.activity.categories[0]!;
    usedPrimary.set(p, (usedPrimary.get(p) ?? 0) + 1);
    spent += cost ?? 0;
    lastHard = (best.activity.difficulty ?? 0) >= 4 || (fullDay ?? false);
  }

  // Meals: lunch on Sat/Sun if free, dinner Friday.
  for (const day of [1, 2]) {
    const date = slotDate(input.friday, { id: "sat-morning", label: "", dayOffset: day, start: "", end: "" });
    const lunch = { start: fromNzLocal(date, "12:00").toISOString(), end: fromNzLocal(date, "12:45").toISOString() };
    const busy = items.find((i) => i.kind === "activity" && overlaps(i, lunch));
    items.push({
      id: newId("pi"),
      activityId: null,
      title: busy ? "Lunch (pack one)" : "Lunch",
      start: lunch.start,
      end: lunch.end,
      kind: "meal",
      costNZD: null,
      notes: busy ? `During ${busy.title}` : "",
      locked: false,
    });
  }
  for (const rest of cfg.restSlots) {
    const slot = WEEKEND_SLOTS.find((s) => s.id === rest)!;
    const date = slotDate(input.friday, slot);
    const w = { start: fromNzLocal(date, slot.start).toISOString(), end: fromNzLocal(date, slot.end).toISOString() };
    if (items.some((i) => i.kind === "activity" && overlaps(i, w))) continue;
    items.push({ id: newId("pi"), activityId: null, title: "Rest & recharge", start: w.start, end: w.end, kind: "rest", costNZD: null, notes: "Unscheduled time on purpose", locked: false });
  }

  items.sort((a, b) => a.start.localeCompare(b.start));
  const now = nowIso();
  return {
    id: newId("plan"),
    title: `${PLAN_STYLES.find((s) => s.id === input.style)!.label} weekend`,
    startDate: input.friday,
    endDate: slotDate(input.friday, WEEKEND_SLOTS[WEEKEND_SLOTS.length - 1]!),
    style: input.style,
    budgetNZD: input.budgetNZD,
    items,
    notes: "",
    createdAt: now,
    updatedAt: now,
  };
}

/* ------------------------------------------------------------------ */
/* Validation                                                           */
/* ------------------------------------------------------------------ */

export interface PlanIssue {
  itemId: string | null;
  severity: "error" | "warning" | "info";
  message: string;
}

export function validatePlan(plan: WeekendPlan, activitiesById: Map<string, Activity>, ctx?: Pick<EngineContext, "weather" | "now">): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const items = [...plan.items].sort((a, b) => a.start.localeCompare(b.start));

  for (const i of items) {
    if (new Date(i.end) <= new Date(i.start)) issues.push({ itemId: i.id, severity: "error", message: `"${i.title}" ends before it starts` });
  }

  // Overlaps between non-meal blocks (travel may legitimately abut activities).
  const blocks = items.filter((i) => i.kind !== "meal" && i.kind !== "rest");
  for (let x = 0; x < blocks.length; x++)
    for (let y = x + 1; y < blocks.length; y++) {
      const a = blocks[x]!;
      const b = blocks[y]!;
      if (overlaps(a, b)) issues.push({ itemId: b.id, severity: "error", message: `"${b.title}" overlaps "${a.title}"` });
    }

  // Travel between consecutive activities.
  const acts = items.filter((i) => i.kind === "activity" && i.activityId && activitiesById.has(i.activityId));
  for (let k = 1; k < acts.length; k++) {
    const prev = acts[k - 1]!;
    const cur = acts[k]!;
    const pa = activitiesById.get(prev.activityId!)!;
    const ca = activitiesById.get(cur.activityId!)!;
    const gap = (new Date(cur.start).getTime() - new Date(prev.end).getTime()) / MIN;
    if (gap < 0) continue;
    if (nzDate(prev.end) !== nzDate(cur.start)) continue;
    const t = estimateTravel(pa.location, ca.location, "car").minutes;
    if (gap < t) {
      issues.push({ itemId: cur.id, severity: "warning", message: `Only ${Math.round(gap)} min between "${prev.title}" and "${cur.title}" — travel is roughly ${formatMinutes(t)}` });
    }
  }

  for (const i of acts) {
    const a = activitiesById.get(i.activityId!)!;
    const s = new Date(i.start).getTime();
    const e = new Date(i.end).getTime();
    const open = openIntervals(a, s, e);
    if (open && !open.some((o) => o.start <= s && o.end >= e)) {
      issues.push({ itemId: i.id, severity: "warning", message: `"${i.title}" may be closed for part of this time (${weekdayOf(nzDate(i.start))} indicative hours)` });
    }
    if (a.booking === "required") issues.push({ itemId: i.id, severity: "info", message: `"${i.title}" needs booking` });
    if (a.event?.recurrence) issues.push({ itemId: i.id, severity: "info", message: `"${i.title}" is recurring — confirm it's on` });
    if (ctx) {
      const wx = ctx.weather[a.location.weatherZone] ?? ctx.weather.christchurch;
      const w = assessWeather(a, wx, i.start, i.end, ctx.now);
      if (w.known && w.suggestIndoor) issues.push({ itemId: i.id, severity: "warning", message: `Poor weather forecast for "${i.title}" (${w.cautions[0] ?? w.summary}) — consider swapping for an indoor option` });
    }
    if (a.weather.needsDaylight) {
      // Rough check: activity finishing after 21:30 local in summer or 17:30 in winter.
      const endLocal = nzTime(i.end);
      const month = Number(nzDate(i.end).slice(5, 7));
      const lastLight = month >= 5 && month <= 8 ? "17:15" : month >= 11 || month <= 2 ? "21:15" : "19:00";
      if (endLocal > lastLight) issues.push({ itemId: i.id, severity: "warning", message: `"${i.title}" may run past dark` });
    }
  }

  // Energy: two demanding activities on one day.
  const byDay = new Map<string, Activity[]>();
  for (const i of acts) {
    const d = nzDate(i.start);
    byDay.set(d, [...(byDay.get(d) ?? []), activitiesById.get(i.activityId!)!]);
  }
  for (const [d, list] of byDay) {
    if (list.filter((a) => (a.difficulty ?? 0) >= 4).length >= 2)
      issues.push({ itemId: null, severity: "warning", message: `Two demanding activities on ${weekdayOf(d)} — leave room to recover` });
  }

  const total = items.reduce((a, i) => a + (i.costNZD ?? 0), 0);
  if (plan.budgetNZD != null && total > plan.budgetNZD)
    issues.push({ itemId: null, severity: "warning", message: `Estimated $${total} is over your $${plan.budgetNZD} budget` });

  return issues;
}

export function planTotalCost(plan: WeekendPlan): number {
  return plan.items.reduce((a, i) => a + (i.costNZD ?? 0), 0);
}
