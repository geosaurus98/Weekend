/**
 * Pacific/Auckland date & time helpers.
 *
 * All user-facing dates are local NZ dates ("YYYY-MM-DD") and times ("HH:mm", 24-hour).
 * Instants are stored as ISO-8601 UTC strings. These helpers never rely on the
 * host machine's time zone, so they behave identically on servers, phones and CI.
 */
import type { Season, Weekday } from "../domain/types";

export const NZ_TZ = "Pacific/Auckland";
export const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const partsFmt = new Intl.DateTimeFormat("en-NZ", {
  timeZone: NZ_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function nzParts(instant: Date | string | number): LocalParts {
  const d = instant instanceof Date ? instant : new Date(instant);
  const out: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(d)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour! === 24 ? 0 : out.hour!,
    minute: out.minute!,
    second: out.second!,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local NZ date string (YYYY-MM-DD) for an instant. */
export function nzDate(instant: Date | string | number = Date.now()): string {
  const p = nzParts(instant);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Local NZ time (HH:mm) for an instant. */
export function nzTime(instant: Date | string | number = Date.now()): string {
  const p = nzParts(instant);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Offset of Pacific/Auckland from UTC at the given instant, in minutes (e.g. +780 in summer). */
export function nzOffsetMinutes(instant: Date | number): number {
  const d = instant instanceof Date ? instant : new Date(instant);
  const p = nzParts(d);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** Convert a local NZ date + time to a UTC Date. Handles DST transitions. */
export function fromNzLocal(date: string, time = "00:00"): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  // Two-pass offset resolution handles the DST boundary correctly.
  let guess = naive - nzOffsetMinutes(naive) * 60000;
  guess = naive - nzOffsetMinutes(guess) * 60000;
  return new Date(guess);
}

export function parseHm(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function formatHm(totalMinutes: number): string {
  const m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Add whole days to a YYYY-MM-DD date (calendar arithmetic, TZ-independent). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Monday-start weekday for a YYYY-MM-DD local date. */
export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7]!;
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: string): string {
  return addDays(date, -WEEKDAYS.indexOf(weekdayOf(date)));
}

/** The upcoming (or current) weekend's Friday, given a local date. */
export function upcomingFriday(date: string): string {
  const wd = WEEKDAYS.indexOf(weekdayOf(date));
  if (wd === 5) return addDays(date, -1); // Saturday → this weekend's Friday
  if (wd === 6) return addDays(date, -2); // Sunday
  return addDays(date, 4 - wd);
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number) as [number, number, number];
  const [y2, m2, d2] = b.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/** Southern-hemisphere meteorological season. */
export function seasonOf(date: string): Season {
  const month = Number(date.slice(5, 7));
  if (month === 12 || month <= 2) return "summer";
  if (month <= 5) return "autumn";
  if (month <= 8) return "winter";
  return "spring";
}

const dateFmt = new Intl.DateTimeFormat("en-NZ", {
  timeZone: NZ_TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
});
const longDateFmt = new Intl.DateTimeFormat("en-NZ", {
  timeZone: NZ_TZ,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** e.g. "Sat 6 Dec" */
export function formatNzDate(date: string): string {
  return dateFmt.format(fromNzLocal(date, "12:00"));
}
export function formatNzLongDate(date: string): string {
  return longDateFmt.format(fromNzLocal(date, "12:00"));
}

/** e.g. "Sat 6 Dec, 14:30" */
export function formatNzInstant(iso: string): string {
  return `${formatNzDate(nzDate(iso))}, ${nzTime(iso)}`;
}

/** Human "3 h ago" style relative age. */
export function formatAge(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function formatHours(h: number): string {
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (Number.isInteger(h)) return `${h} h`;
  const whole = Math.floor(h);
  const mins = Math.round((h - whole) * 60);
  return mins === 0 ? `${whole} h` : `${whole} h ${mins} min`;
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  return formatHours(min / 60);
}

/**
 * Approximate sunrise/sunset (local HH:mm) via the NOAA solar algorithm.
 * Accurate to a few minutes — used offline when no forecast is available.
 */
export function sunTimes(date: string, lat: number, lon: number): { sunrise: string; sunset: string } | null {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const rad = Math.PI / 180;
  const dayOfYear = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000);
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const zenith = 90.833 * rad;
  const cosHa = Math.cos(zenith) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const ha = Math.acos(cosHa) / rad;
  const sunriseUtcMin = 720 - 4 * (lon + ha) - eqTime;
  const sunsetUtcMin = 720 - 4 * (lon - ha) - eqTime;
  const base = Date.UTC(y, m - 1, d);
  return {
    sunrise: nzTime(base + sunriseUtcMin * 60000),
    sunset: nzTime(base + sunsetUtcMin * 60000),
  };
}
