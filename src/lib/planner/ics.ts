/** Minimal RFC 5545 iCalendar export (no external dependency). */
import type { Activity, WeekendPlan } from "../domain/types";

const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function escapeIcsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\;");
}

/** Fold lines longer than 75 octets per RFC 5545 §3.1. */
export function foldIcsLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (currentBytes + b > limit) {
      out.push(current);
      current = "";
      currentBytes = 0;
    }
    current += ch;
    currentBytes += b;
  }
  out.push(current);
  return out.join("\r\n ");
}

export interface IcsEvent {
  uid: string;
  start: string;
  end: string;
  summary: string;
  description?: string;
  location?: string;
  url?: string;
}

export function buildIcs(events: IcsEvent[], calName = "Weekend"): string {
  const stamp = fmt(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Weekend//Activity Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    "X-WR-TIMEZONE:Pacific/Auckland",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@weekend.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${fmt(e.start)}`,
      `DTEND:${fmt(e.end)}`,
      `SUMMARY:${escapeIcsText(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeIcsText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeIcsText(e.location)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

export function planToIcs(plan: WeekendPlan, activitiesById: Map<string, Activity>): string {
  const events: IcsEvent[] = plan.items
    .filter((i) => i.kind === "activity" || i.kind === "custom" || i.kind === "meal")
    .map((i) => {
      const a = i.activityId ? activitiesById.get(i.activityId) : undefined;
      const src = a?.sources.find((s) => s.url)?.url;
      return {
        uid: i.id,
        start: i.start,
        end: i.end,
        summary: i.title,
        description: [i.notes, a?.summary, a?.safetyNotes.join(" "), "Planned with Weekend — details are estimates; check official sources."].filter(Boolean).join("\n"),
        location: a ? `${a.location.name}, ${a.location.region}` : undefined,
        url: src,
      };
    });
  return buildIcs(events, plan.title);
}
