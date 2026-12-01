/**
 * Deterministic, explainable recommendation engine.
 *
 * Pipeline:
 *   1. Resolve the request window (Pacific/Auckland) and travel estimate.
 *   2. Apply HARD constraints (time, budget, travel, setting, difficulty, dates,
 *      opening hours, daylight, season, dislikes). Excluded activities are
 *      returned with reasons so the UI can answer "why not X?".
 *   3. Score the survivors on nine weighted factors (0..1 each) + small bonuses.
 *      Unknown inputs score conservatively and are flagged — never as a perfect match.
 *   4. Re-rank for diversity with seeded jitter so results stay fresh but reproducible.
 *
 * No React, no I/O — everything comes in through arguments.
 */
import type {
  Activity,
  CategoryId,
  Company,
  Exclusion,
  FactorId,
  FactorResult,
  Range,
  Reason,
  Recommendation,
  RecommendationRequest,
  TravelEstimate,
} from "../domain/types";
import { categoryLabel } from "../data/categories";
import { estimateTravel, haversineKm, travelCostNZD } from "../geo/distance";
import { addDays, formatHours, formatMinutes, fromNzLocal, nzTime, parseHm, seasonOf, weekdayOf } from "../time/nz";
import { hashString, mulberry32 } from "../util/random";
import { assessWeather, badWeatherLevel } from "../weather/suitability";
import type { EngineContext } from "./context";
import { learnCategoryAffinities, type LearnedSignal } from "./learning";
import { daylightIntervals, intersect, occurrencesInRange, openIntervals, type Interval } from "./occurrence";
import { normaliseWeights } from "./weights";

export interface RecommendOptions {
  limit?: number;
  /** 0 = pure score order, 1 = strong diversity. Defaults to preferences.diversity. */
  diversity?: number;
  /** Skip diversity re-ranking (used by the planner, which handles variety itself). */
  raw?: boolean;
}

export interface RecommendResult {
  results: Recommendation[];
  excluded: Exclusion[];
  window: { start: string; end: string; minutes: number };
}

const MIN = 60000;

export const PEOPLE_FOR_COMPANY: Record<Company, number> = { solo: 1, partner: 2, friends: 3, group: 4 };

/** Resolve the request into an absolute window. */
export function resolveWindow(req: RecommendationRequest): Interval {
  const start = fromNzLocal(req.date, req.startTime).getTime();
  let endDate = req.endDate ?? req.date;
  if (!req.endDate && parseHm(req.endTime) <= parseHm(req.startTime)) endDate = addDays(req.date, 1);
  const end = fromNzLocal(endDate, req.endTime).getTime();
  return { start, end: Math.max(end, start) };
}

/** Preparation time before leaving (packing, getting ready). */
export function prepMinutes(a: Activity): number {
  if (a.weather.alpine || (a.difficulty ?? 0) >= 4) return 30;
  if (a.setting === "outdoor" && a.kind !== "place") return 20;
  return 10;
}

/** A safety buffer on top of the expected duration (10%, at least 10 min). */
export function bufferMinutes(durationMin: number): number {
  return Math.max(10, Math.round(durationMin * 0.1));
}

interface Feasibility {
  ok: boolean;
  reasons: string[];
  slot: Interval | null;
  durationMin: number | null;
  occurrence?: { start: number; end: number; confirmed: boolean };
}

function checkFeasibility(
  a: Activity,
  req: RecommendationRequest,
  win: Interval,
  travel: TravelEstimate,
  ctx: EngineContext,
): Feasibility {
  const reasons: string[] = [];
  const prep = prepMinutes(a);
  const t = travel.minutes;
  const winMin = (win.end - win.start) / MIN;

  // Duration: unknown → assume a modest 2 h so it isn't treated as a perfect fit.
  const dMin = (a.durationHours?.min ?? 2) * 60;
  const dMax = (a.durationHours?.max ?? Math.max(2, a.durationHours?.min ?? 2)) * 60;

  // Earliest arrival and latest departure from the activity.
  const arriveEarliest = win.start + (prep + t) * MIN;
  const leaveLatest = win.end - t * MIN;
  const required = dMin + bufferMinutes(dMin);

  if (2 * t + prep + required > winMin) {
    reasons.push(
      `Needs about ${formatMinutes(2 * t + prep + required)} including return travel — you have ${formatMinutes(winMin)}`,
    );
    return { ok: false, reasons, slot: null, durationMin: null };
  }

  // Events: an occurrence must fit between arrival and departure.
  if (a.kind === "event" || a.kind === "recurring") {
    if (a.event?.status === "cancelled") return { ok: false, reasons: ["Cancelled"], slot: null, durationMin: null };
    const occ = occurrencesInRange(a, win.start, win.end).filter(
      (o) => o.start >= arriveEarliest - 5 * MIN && Math.min(o.end, o.start + required * MIN) <= leaveLatest,
    );
    if (!occ.length) {
      reasons.push(a.kind === "recurring" ? "Doesn't usually run in your time window" : "Not on during your time window");
      return { ok: false, reasons, slot: null, durationMin: null };
    }
    const o = occ[0]!;
    if (o.end < ctx.now) return { ok: false, reasons: ["Already finished"], slot: null, durationMin: null };
    const end = Math.min(o.end, leaveLatest, o.start + dMax * MIN);
    return { ok: true, reasons, slot: { start: o.start, end }, durationMin: (end - o.start) / MIN, occurrence: o };
  }

  // Candidate on-site intervals: [arriveEarliest, leaveLatest] ∩ opening hours ∩ daylight.
  let avail: Interval[] = [{ start: arriveEarliest, end: leaveLatest }];
  const open = openIntervals(a, win.start, win.end);
  if (open) {
    avail = intersect(avail, open);
    if (!avail.length || avail.every((i) => i.end - i.start < required * MIN)) {
      const day = weekdayOf(req.date);
      reasons.push(
        open.length === 0
          ? `Usually closed then (indicative ${day} hours)`
          : "Not open long enough during your window (indicative hours)",
      );
      return { ok: false, reasons, slot: null, durationMin: null };
    }
  }
  if (a.weather.needsDaylight) {
    const zone = ctx.weather[a.location.weatherZone];
    const daylight = daylightIntervals(a.location.lat, a.location.lon, win.start, win.end, zone);
    // Aim to finish 15 minutes before sunset.
    const usable = daylight.map((d) => ({ start: d.start, end: d.end - 15 * MIN }));
    avail = intersect(avail, usable);
    if (!avail.some((i) => i.end - i.start >= required * MIN)) {
      reasons.push("Not enough daylight in your window");
      return { ok: false, reasons, slot: null, durationMin: null };
    }
  }
  const fit = avail.find((i) => i.end - i.start >= required * MIN);
  if (!fit) {
    reasons.push("Doesn't fit your time window");
    return { ok: false, reasons, slot: null, durationMin: null };
  }
  const onSite = Math.min(dMax, (fit.end - fit.start) / MIN - bufferMinutes(dMin));
  return {
    ok: true,
    reasons,
    slot: { start: fit.start, end: fit.start + Math.max(dMin, onSite) * MIN },
    durationMin: Math.max(dMin, onSite),
  };
}

/* ------------------------------------------------------------------ */
/* Factor scoring                                                       */
/* ------------------------------------------------------------------ */

interface ScoreCtx {
  req: RecommendationRequest;
  ctx: EngineContext;
  learned: Map<CategoryId, LearnedSignal>;
  historyCountByActivity: Map<string, number>;
  avgEnjoymentByActivity: Map<string, number>;
  historyCategories: Set<CategoryId>;
  bucketActivityIds: Set<string>;
  win: Interval;
}

function interestFactor(a: Activity, s: ScoreCtx, reasons: Reason[]): { value: number; known: boolean } {
  const prefs = s.ctx.preferences;
  let best = -1;
  let known = false;
  let bestCat: CategoryId | null = null;
  for (const c of a.categories) {
    const r = prefs.interests[c];
    let v = r == null ? 0.5 : (r + 2) / 4;
    if (r != null) known = true;
    if (prefs.curious.includes(c)) v = Math.max(v, 0.75);
    const l = s.learned.get(c);
    if (l) v += 0.2 * l.adjustment;
    if (s.req.categories.includes(c)) v = Math.max(v, 0.9);
    if (v > best) {
      best = v;
      bestCat = c;
    }
  }
  const value = Math.max(0, Math.min(1, best));
  if (bestCat) {
    const r = prefs.interests[bestCat];
    const l = s.learned.get(bestCat);
    if (prefs.curious.includes(bestCat) && (r ?? 0) < 2) {
      reasons.push({ text: `You're curious about ${categoryLabel(bestCat).toLowerCase()}`, tone: "positive" });
    } else if ((r ?? 0) >= 1.5) {
      reasons.push({ text: `Matches your love of ${categoryLabel(bestCat).toLowerCase()}`, tone: "positive" });
    } else if (l && l.adjustment > 0.3) {
      reasons.push({ text: `Similar to experiences you've enjoyed`, tone: "positive" });
    }
  }
  return { value, known };
}

function timeFactor(a: Activity, f: Feasibility, travel: TravelEstimate, s: ScoreCtx, reasons: Reason[]) {
  const winMin = (s.win.end - s.win.start) / MIN;
  const used = 2 * travel.minutes + prepMinutes(a) + (f.durationMin ?? 120);
  const u = used / winMin;
  const known = a.durationHours != null;
  let value = u >= 0.35 ? 1 : 0.55 + u;
  if (!known) value = Math.min(value, 0.5);
  if (known && winMin <= 6 * 60)
    reasons.push({ text: `Fits within your ${formatHours(Math.round(winMin / 30) / 2)} window`, tone: "positive" });
  return { value: Math.min(1, value), known };
}

function budgetFactor(a: Activity, s: ScoreCtx, total: Range | null, reasons: Reason[]) {
  if (!a.costNZD || !total) return { value: 0.4, known: false };
  const budget = s.req.maxBudget;
  if (a.costNZD.max === 0) reasons.push({ text: "Free to do", tone: "positive" });
  if (total.max <= budget) {
    if (a.costNZD.max > 0 && total.max <= budget * 0.5) reasons.push({ text: "Well under your budget", tone: "positive" });
    return { value: 1, known: true };
  }
  if (total.min <= budget) return { value: 0.65, known: true };
  return { value: 0.2, known: true };
}

function travelFactor(a: Activity, travel: TravelEstimate, s: ScoreCtx, reasons: Reason[], cautions: Reason[]) {
  const max = Math.max(15, s.req.maxTravelMinutes);
  let value = 1 - 0.6 * Math.min(1, travel.minutes / max);
  const dMax = (a.durationHours?.max ?? 2) * 60;
  if (2 * travel.minutes > dMax * 1.5 && travel.minutes > 30) {
    value -= 0.2;
    cautions.push({ text: "Long drive for a short visit — consider combining with something nearby", tone: "caution" });
  }
  if (travel.minutes <= 20) reasons.push({ text: `Only ~${travel.minutes} min away`, tone: "positive" });
  else if (travel.minutes <= 45) reasons.push({ text: `A short ~${travel.minutes} min ${travel.mode === "car" ? "drive" : "trip"}`, tone: "neutral" });
  return { value: Math.max(0, value), known: true };
}

function socialFactor(a: Activity, s: ScoreCtx, reasons: Reason[]) {
  const sf = a.social;
  const company = s.req.company;
  const match =
    company === "solo" ? sf.solo : company === "partner" ? sf.couples : company === "friends" ? sf.friends || sf.groups : sf.groups;
  let value = match ? 1 : 0.35;
  if (s.req.meetNewPeople) {
    if (sf.meetNewPeople) {
      reasons.push({ text: "Good for meeting new people", tone: "positive" });
      if (sf.organised) reasons.push({ text: "Organised group — easy to join solo", tone: "positive" });
    } else value *= 0.45;
  } else if (company === "solo" && sf.solo && sf.meetNewPeople) {
    value = Math.min(1, value + 0.05);
  }
  if (company === "friends" && sf.friends && sf.groups && !s.req.meetNewPeople)
    reasons.push({ text: "Great with friends", tone: "neutral" });
  return { value, known: true };
}

const ENERGY_IDEAL: Record<RecommendationRequest["energy"], [number, number]> = {
  low: [1, 2],
  medium: [2, 3],
  high: [3, 5],
};

function energyFactor(a: Activity, s: ScoreCtx, reasons: Reason[], cautions: Reason[]) {
  if (a.difficulty == null) {
    cautions.push({ text: "Difficulty unknown", tone: "caution" });
    return { value: 0.5, known: false };
  }
  const [lo, hi] = ENERGY_IDEAL[s.req.energy];
  const dist = a.difficulty < lo ? lo - a.difficulty : a.difficulty > hi ? a.difficulty - hi : 0;
  const fitness = s.ctx.preferences.fitness;
  if (a.difficulty >= fitness + 2) cautions.push({ text: "Harder than your usual fitness level", tone: "caution" });
  if (dist === 0) {
    if (s.req.energy === "high" && a.difficulty >= 4) reasons.push({ text: "A proper physical challenge", tone: "positive" });
    if (s.req.energy === "low" && a.difficulty <= 1) reasons.push({ text: "Easy-going — good for a low-energy day", tone: "positive" });
  }
  return { value: Math.max(0, 1 - 0.3 * dist), known: true };
}

function noveltyFactor(a: Activity, s: ScoreCtx, reasons: Reason[]) {
  const times = s.historyCountByActivity.get(a.id) ?? 0;
  const newCats = a.categories.filter((c) => !s.historyCategories.has(c));
  const avg = s.avgEnjoymentByActivity.get(a.id);
  let value: number;
  if (times === 0) value = newCats.length === a.categories.length ? 1 : 0.8;
  else if (times === 1) value = 0.45;
  else value = 0.25;

  if (s.req.novelty === "familiar") {
    if (times > 0 && (avg ?? 3) >= 4) {
      value = 0.95;
      reasons.push({ text: "An old favourite you rated highly", tone: "positive" });
    } else if (times === 0) value = 0.5;
  } else if (s.req.novelty === "new" && times > 0) {
    value *= 0.4;
  }
  if (times === 0 && s.req.novelty !== "familiar") {
    if (s.ctx.history.length > 0 && newCats.length > 0) {
      reasons.push({ text: `You've never tried ${categoryLabel(newCats[0]!).toLowerCase()} before`, tone: "positive" });
    } else reasons.push({ text: "Something you haven't done yet", tone: "neutral" });
  }
  return { value, known: true };
}

function seasonFactor(a: Activity, s: ScoreCtx, reasons: Reason[]) {
  const season = seasonOf(s.req.date);
  if (!a.seasons.length) return { value: 0.75, known: true };
  if (a.seasons.includes(season)) {
    if (a.seasons.length <= 2) reasons.push({ text: `Best in ${season} — it's in season now`, tone: "positive" });
    return { value: 1, known: true };
  }
  return { value: 0.25, known: true };
}

/* ------------------------------------------------------------------ */
/* Main entry                                                           */
/* ------------------------------------------------------------------ */

export function recommend(
  activities: Activity[],
  req: RecommendationRequest,
  ctx: EngineContext,
  opts: RecommendOptions = {},
): RecommendResult {
  const win = resolveWindow(req);
  const weights = normaliseWeights(ctx.preferences.weights);
  const byId = new Map(activities.map((a) => [a.id, a]));
  const learned = learnCategoryAffinities(ctx, byId);

  const historyCountByActivity = new Map<string, number>();
  const enjoyment = new Map<string, number[]>();
  const historyCategories = new Set<CategoryId>();
  for (const h of ctx.history) {
    if (h.activityId) {
      historyCountByActivity.set(h.activityId, (historyCountByActivity.get(h.activityId) ?? 0) + 1);
      if (h.enjoyment != null) enjoyment.set(h.activityId, [...(enjoyment.get(h.activityId) ?? []), h.enjoyment]);
    }
    const cats = h.categories.length ? h.categories : (h.activityId ? byId.get(h.activityId)?.categories : []) ?? [];
    for (const c of cats) historyCategories.add(c);
  }
  const avgEnjoymentByActivity = new Map([...enjoyment].map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
  const bucketActivityIds = new Set(
    ctx.bucket.filter((b) => b.status !== "done").flatMap((b) => b.relatedActivityIds),
  );
  const recentDismissals = new Set(
    ctx.feedback
      .filter((f) => (f.type === "dismissed" || f.type === "not-interested") && ctx.now - new Date(f.createdAt).getTime() < 30 * 86400000)
      .map((f) => f.activityId),
  );

  const s: ScoreCtx = {
    req,
    ctx,
    learned,
    historyCountByActivity,
    avgEnjoymentByActivity,
    historyCategories,
    bucketActivityIds,
    win,
  };
  const people = PEOPLE_FOR_COMPANY[req.company];
  const season = seasonOf(req.date);
  const homeWeather = ctx.weather[req.origin.weatherZone] ?? ctx.weather.christchurch;
  const results: Recommendation[] = [];
  const excluded: Exclusion[] = [];

  for (const a of activities) {
    const why: string[] = [];
    // --- Preference-based hard filters ---
    if (ctx.preferences.dislikedActivityIds.includes(a.id)) why.push("You marked this as disliked");
    if (recentDismissals.has(a.id)) why.push("You dismissed this recently");
    if (req.categories.length && !a.categories.some((c) => req.categories.includes(c))) why.push("Not in your chosen categories");
    const hated = a.categories.filter((c) => (ctx.preferences.interests[c] ?? 0) <= -2);
    if (hated.length && !a.categories.some((c) => req.categories.includes(c)))
      why.push(`You dislike ${categoryLabel(hated[0]!).toLowerCase()}`);
    if (req.setting === "indoor" && a.setting === "outdoor") why.push("Outdoors — you asked for indoor");
    if (req.setting === "outdoor" && a.setting === "indoor") why.push("Indoors — you asked for outdoor");
    if (a.difficulty != null && a.difficulty > req.difficulty.max) why.push(`Too demanding (difficulty ${a.difficulty}/5)`);
    if (a.seasons.length && !a.seasons.includes(season) && (a.categories.includes("snow") || a.tags.includes("seasonal")))
      why.push(`Only in ${a.seasons.join("/")}`);

    // --- Travel ---
    const travel = estimateTravel(req.origin, { ...a.location, driveMinutesFromChristchurch: a.driveMinutesFromChristchurch }, req.transport);
    if (travel.minutes > req.maxTravelMinutes) why.push(`About ${formatMinutes(travel.minutes)} away — over your ${formatMinutes(req.maxTravelMinutes)} limit`);
    if (req.transport === "public" && !a.publicTransport && haversineKm(req.origin, a.location) > 3)
      why.push("Not known to be reachable by public transport");
    if (req.transport === "bike" && travel.km > 30) why.push("Too far to bike");
    if (req.transport === "walk" && travel.km > 6) why.push("Too far to walk");

    // --- Budget ---
    const tCost = travelCostNZD(travel, people);
    const total: Range | null = a.costNZD ? { min: a.costNZD.min + tCost, max: a.costNZD.max + tCost } : null;
    if (req.strictBudget && total && total.min > req.maxBudget)
      why.push(`From ~$${Math.round(total.min)} incl. travel — over your $${req.maxBudget} budget`);

    // --- Time / dates / hours / daylight ---
    const f = why.length ? null : checkFeasibility(a, req, win, travel, ctx);
    if (f && !f.ok) why.push(...f.reasons);

    if (why.length || !f) {
      excluded.push({ activity: a, reasons: why });
      continue;
    }

    // --- Scoring ---
    const reasons: Reason[] = [];
    const cautions: Reason[] = [];
    const slotStart = new Date(f.slot!.start).toISOString();
    const slotEnd = new Date(f.slot!.end).toISOString();
    const zoneWeather = ctx.weather[a.location.weatherZone];
    const usingHome = !zoneWeather && !!homeWeather;
    const wa = assessWeather(a, zoneWeather ?? homeWeather, slotStart, slotEnd, ctx.now);
    let weatherValue = wa.score;
    let weatherKnown = wa.known;
    if (usingHome && a.setting !== "indoor" && wa.known) {
      weatherValue = Math.min(weatherValue, 0.8);
      cautions.push({ text: "Using your home forecast — conditions at the destination may differ", tone: "caution" });
    }
    if (a.setting === "indoor" || a.weather.rainyDayFriendly) {
      const bad = badWeatherLevel(zoneWeather ?? homeWeather, slotStart, slotEnd);
      if (bad > 0.4) {
        weatherValue = Math.max(weatherValue, 0.85 + 0.15 * bad);
        weatherKnown = true;
        reasons.push({ text: "A good option given the weather", tone: "positive" });
      }
    }
    if (a.setting !== "indoor") {
      if (wa.known && wa.score >= 0.8 && a.weather.sensitivity !== "none")
        reasons.push({ text: a.weather.alpine ? "Settled forecast (mountain weather can still change)" : "Good outdoor weather forecast", tone: "positive" });
      for (const c of wa.cautions) cautions.push({ text: c, tone: "caution" });
      if (wa.suggestIndoor) cautions.push({ text: "Poor conditions — consider an indoor alternative", tone: "caution" });
    }

    const raw: Record<FactorId, { value: number; known: boolean }> = {
      interest: interestFactor(a, s, reasons),
      weather: { value: weatherValue, known: weatherKnown },
      time: timeFactor(a, f, travel, s, reasons),
      budget: budgetFactor(a, s, total, reasons),
      travel: travelFactor(a, travel, s, reasons, cautions),
      social: socialFactor(a, s, reasons),
      energy: energyFactor(a, s, reasons, cautions),
      novelty: noveltyFactor(a, s, reasons),
      season: seasonFactor(a, s, reasons),
    };
    const factors: FactorResult[] = (Object.keys(raw) as FactorId[]).map((id) => ({
      id,
      value: raw[id].value,
      known: raw[id].known,
      weight: weights[id],
    }));
    let score = factors.reduce((acc, x) => acc + x.value * x.weight, 0);

    const bonuses: { label: string; points: number }[] = [];
    if (bucketActivityIds.has(a.id)) {
      bonuses.push({ label: "On your bucket list", points: 6 });
      reasons.unshift({ text: "On your bucket list — and it fits today", tone: "positive" });
    }
    if (ctx.preferences.favouriteActivityIds.includes(a.id)) bonuses.push({ label: "Favourite", points: 3 });
    if (a.kind === "event" && f.occurrence?.confirmed) {
      bonuses.push({ label: "Happening in your window", points: 4 });
      reasons.unshift({ text: `On ${nzTime(f.occurrence.start)} during your window`, tone: "positive" });
    }
    if (a.kind === "recurring") {
      reasons.unshift({ text: `Usually runs ${nzTime(f.occurrence!.start)}–${nzTime(f.occurrence!.end)}`, tone: "neutral" });
      cautions.push({ text: "Recurring — confirm it's on this date", tone: "caution" });
    }
    if (a.booking === "required") cautions.push({ text: "Booking required", tone: "caution" });
    if (a.costNZD == null) cautions.push({ text: "Cost unknown — check before going", tone: "caution" });
    if (a.confidence === "unknown") {
      score *= 0.92;
      cautions.push({ text: "Details unverified", tone: "caution" });
    }
    if (a.confidence === "demo") cautions.push({ text: "Demo data — not a real event", tone: "caution" });
    if (a.weather.alpine || (a.difficulty ?? 0) >= 4)
      cautions.push({ text: "Check official track, closure and mountain forecast info before going", tone: "caution" });

    score += bonuses.reduce((acc, b) => acc + b.points, 0);
    results.push({
      activity: a,
      score: Math.max(0, Math.min(100, Math.round(score))),
      factors,
      bonuses,
      reasons: dedupeReasons(reasons).slice(0, 5),
      cautions: dedupeReasons(cautions),
      travel,
      slot: { start: slotStart, end: slotEnd },
      totalCostEstimate: total,
      occurrenceStart: f.occurrence ? new Date(f.occurrence.start).toISOString() : undefined,
    });
  }

  results.sort((x, y) => y.score - x.score || x.activity.name.localeCompare(y.activity.name));
  const diversified = opts.raw
    ? results
    : diversify(results, opts.diversity ?? ctx.preferences.diversity, ctx.seed ?? hashString(req.date), ctx.recentlyShown ?? []);
  return {
    results: opts.limit ? diversified.slice(0, opts.limit) : diversified,
    excluded,
    window: { start: new Date(win.start).toISOString(), end: new Date(win.end).toISOString(), minutes: (win.end - win.start) / MIN },
  };
}

function dedupeReasons(rs: Reason[]): Reason[] {
  const seen = new Set<string>();
  return rs.filter((r) => (seen.has(r.text) ? false : (seen.add(r.text), true)));
}

/**
 * Greedy diversity re-ranking (maximal-marginal-relevance style):
 * penalise repeats of the same primary category and region, rotate recently shown
 * items down a little, and add small seeded jitter for freshness.
 */
export function diversify(
  ranked: Recommendation[],
  diversity: number,
  seed: number,
  recentlyShown: string[] = [],
): Recommendation[] {
  if (diversity <= 0 || ranked.length < 3) return ranked;
  const rand = mulberry32(seed);
  const jitter = new Map(ranked.map((r) => [r.activity.id, (rand() - 0.5) * 6 * diversity]));
  const recent = new Set(recentlyShown);
  const pool = [...ranked];
  const out: Recommendation[] = [];
  const catCount = new Map<string, number>();
  const regionCount = new Map<string, number>();
  while (pool.length) {
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const r = pool[i]!;
      const primary = r.activity.categories[0]!;
      const adj =
        r.score +
        jitter.get(r.activity.id)! -
        diversity * (9 * (catCount.get(primary) ?? 0) + 4 * (regionCount.get(r.activity.location.region) ?? 0)) -
        (recent.has(r.activity.id) ? 6 * diversity : 0);
      if (adj > bestVal) {
        bestVal = adj;
        bestIdx = i;
      }
    }
    const [pick] = pool.splice(bestIdx, 1);
    out.push(pick!);
    const p = pick!.activity.categories[0]!;
    catCount.set(p, (catCount.get(p) ?? 0) + 1);
    regionCount.set(pick!.activity.location.region, (regionCount.get(pick!.activity.location.region) ?? 0) + 1);
  }
  return out;
}
