/**
 * Parse iCalendar (.ics) feeds/files into NormalisedEvents.
 * Many venues, councils and clubs publish ICS calendars — this is the most
 * broadly supported "permitted feed" format. Supports DTSTART/DTEND in UTC,
 * floating/TZID local time (treated as Pacific/Auckland) and all-day dates.
 */
import { fromNzLocal } from "../time/nz";
import type { NormalisedEvent } from "./normalise";

function unfold(text: string): string[] {
  return text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
}

function unescape(s: string): string {
  return s.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\;/g, ";").replace(/\\\\/g, "\\");
}

export function parseIcsDate(value: string, params: string): string {
  const v = value.trim();
  if (/VALUE=DATE/i.test(params) || /^\d{8}$/.test(v)) {
    return fromNzLocal(`${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`, "00:00").toISOString();
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) throw new Error(`Bad ICS date: ${v}`);
  const [, y, mo, d, h, mi, s, z] = m;
  if (z) return new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0))).toISOString();
  // TZID or floating — we assume Pacific/Auckland (documented limitation for other zones).
  return fromNzLocal(`${y}-${mo}-${d}`, `${h}:${mi}`).toISOString();
}

export function parseIcs(text: string, sourceLabel = "Imported calendar", sourceUrl?: string): NormalisedEvent[] {
  const lines = unfold(text);
  const events: NormalisedEvent[] = [];
  let cur: Record<string, { value: string; params: string }> | null = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      try {
        if (!cur.DTSTART || !cur.SUMMARY) continue;
        const start = parseIcsDate(cur.DTSTART.value, cur.DTSTART.params);
        const end = cur.DTEND ? parseIcsDate(cur.DTEND.value, cur.DTEND.params) : undefined;
        const geo = cur.GEO?.value.split(";").map(Number);
        events.push({
          sourceId: `ics:${cur.UID?.value ?? `${cur.SUMMARY.value}-${start}`}`,
          title: unescape(cur.SUMMARY.value),
          description: cur.DESCRIPTION ? unescape(cur.DESCRIPTION.value) : undefined,
          start,
          end,
          venue: cur.LOCATION ? unescape(cur.LOCATION.value) : undefined,
          location: geo && geo.length === 2 && geo.every(Number.isFinite) ? { lat: geo[0], lon: geo[1] } : undefined,
          url: cur.URL?.value,
          cancelled: cur.STATUS?.value.toUpperCase() === "CANCELLED",
          source: { label: sourceLabel, url: sourceUrl, type: "feed", retrievedAt: new Date().toISOString() },
        });
      } finally {
        cur = null;
      }
    } else if (cur) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const left = line.slice(0, idx);
      const value = line.slice(idx + 1);
      const [name, ...params] = left.split(";");
      cur[name!.toUpperCase()] = { value, params: params.join(";") };
    }
  }
  return events;
}
