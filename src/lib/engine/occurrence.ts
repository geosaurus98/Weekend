/**
 * Working out *when* an activity can happen inside a requested window:
 * event occurrences, recurring rules, opening hours and daylight.
 */
import type { Activity, Recurrence, WeatherSnapshot } from "../domain/types";
import { WEEKDAYS, addDays, daysBetween, fromNzLocal, nzDate, parseHm, sunTimes, weekdayOf } from "../time/nz";

export interface Interval {
  start: number; // epoch ms
  end: number;
}

export interface Occurrence extends Interval {
  confirmed: boolean;
}

/** Dates (YYYY-MM-DD) covered by [startMs, endMs]. */
export function datesInRange(startMs: number, endMs: number): string[] {
  const first = nzDate(startMs);
  const last = nzDate(endMs);
  const n = Math.max(0, daysBetween(first, last));
  return Array.from({ length: n + 1 }, (_, i) => addDays(first, i));
}

function nthWeekdayMatches(date: string, nth: number): boolean {
  const day = Number(date.slice(8, 10));
  if (nth === -1) {
    return Number(addDays(date, 7).slice(5, 7)) !== Number(date.slice(5, 7));
  }
  return Math.ceil(day / 7) === nth;
}

/** Does the recurrence rule produce an occurrence on this local date? */
export function recursOn(rule: Recurrence, date: string): boolean {
  if (rule.from && date < rule.from) return false;
  if (rule.until && date > rule.until) return false;
  if (!rule.weekdays.includes(weekdayOf(date))) return false;
  switch (rule.freq) {
    case "weekly":
      return true;
    case "fortnightly": {
      const anchor = rule.from ?? "2024-01-01";
      return Math.floor(daysBetween(anchor, date) / 7) % 2 === 0;
    }
    case "monthly-nth-weekday":
      return nthWeekdayMatches(date, rule.nth ?? 1);
  }
}

/** Expand a recurrence into concrete occurrences within a range. */
export function expandRecurrence(rule: Recurrence, startMs: number, endMs: number): Occurrence[] {
  const out: Occurrence[] = [];
  for (const date of datesInRange(startMs, endMs)) {
    if (!recursOn(rule, date)) continue;
    const s = fromNzLocal(date, rule.startTime).getTime();
    let e = fromNzLocal(date, rule.endTime).getTime();
    if (e <= s) e += 86400000;
    if (e > startMs && s < endMs) out.push({ start: s, end: e, confirmed: false });
  }
  return out;
}

/** Occurrences of an event-type activity overlapping a range (empty for non-events). */
export function occurrencesInRange(activity: Activity, startMs: number, endMs: number): Occurrence[] {
  const ev = activity.event;
  if (!ev) return [];
  if (ev.start) {
    const s = new Date(ev.start).getTime();
    const e = ev.end ? new Date(ev.end).getTime() : s + (activity.durationHours?.min ?? 2) * 3600000;
    return e > startMs && s < endMs ? [{ start: s, end: e, confirmed: ev.status === "scheduled" }] : [];
  }
  if (ev.recurrence) return expandRecurrence(ev.recurrence, startMs, endMs);
  return [];
}

/** Open intervals from weekly opening hours, within a range. null hours → always open (unknown). */
/** Evening-only experiences without explicit hours get indicative evening hours. */
const EVENING_HOURS: Activity["openingHours"] = {
  weekly: Object.fromEntries(WEEKDAYS.map((d) => [d, [["17:30", "23:30"]]])),
  note: "Typical evening timing (assumed)",
};

export function effectiveHours(activity: Activity): Activity["openingHours"] {
  if (activity.openingHours) return activity.openingHours;
  if (activity.tags.includes("evening") && activity.kind === "place") return EVENING_HOURS;
  return null;
}

export function openIntervals(activity: Activity, startMs: number, endMs: number): Interval[] | null {
  const oh = effectiveHours(activity);
  if (!oh) return null;
  const out: Interval[] = [];
  for (const date of datesInRange(startMs - 86400000, endMs)) {
    const day = weekdayOf(date);
    for (const [o, c] of oh.weekly[day] ?? []) {
      const s = fromNzLocal(date, o).getTime();
      let e = fromNzLocal(date, c).getTime();
      if (parseHm(c) <= parseHm(o)) e += 86400000;
      if (e > startMs && s < endMs) out.push({ start: Math.max(s, startMs), end: Math.min(e, endMs) });
    }
  }
  return out;
}

/** Daylight intervals (sunrise→sunset) within a range, using forecast data where available. */
export function daylightIntervals(
  lat: number,
  lon: number,
  startMs: number,
  endMs: number,
  snapshot?: WeatherSnapshot | null,
): Interval[] {
  const out: Interval[] = [];
  for (const date of datesInRange(startMs, endMs)) {
    const fromForecast = snapshot?.daily.find((d) => d.date === date);
    let rise: number | null = null;
    let set: number | null = null;
    if (fromForecast?.sunrise && fromForecast.sunset) {
      rise = new Date(fromForecast.sunrise).getTime();
      set = new Date(fromForecast.sunset).getTime();
    } else {
      const st = sunTimes(date, lat, lon);
      if (st) {
        rise = fromNzLocal(date, st.sunrise).getTime();
        set = fromNzLocal(date, st.sunset).getTime();
      }
    }
    if (rise != null && set != null && set > startMs && rise < endMs) {
      out.push({ start: Math.max(rise, startMs), end: Math.min(set, endMs) });
    }
  }
  return out;
}

export function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const x of a)
    for (const y of b) {
      const s = Math.max(x.start, y.start);
      const e = Math.min(x.end, y.end);
      if (e > s) out.push({ start: s, end: e });
    }
  return out.sort((p, q) => p.start - q.start);
}

export { WEEKDAYS };
