/**
 * Event deduplication across sources.
 * Two events are duplicates when they fall on the same local date, start within
 * 90 minutes of each other, have similar titles, and (if both known) are at the
 * same or a nearby venue. The richest/most trusted record wins; sources merge.
 */
import type { Activity } from "../domain/types";
import { haversineKm } from "../geo/distance";
import { nzDate } from "../time/nz";

const STOP = new Set(["the", "a", "an", "and", "of", "at", "in", "on", "with", "for", "live", "presents", "nz", "christchurch", "2024", "2025", "2026", "2027"]);

export function titleTokens(s: string): Set<string> {
  return new Set(
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );
}

export function titleSimilarity(a: string, b: string): number {
  const A = titleTokens(a);
  const B = titleTokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  const jaccard = inter / (A.size + B.size - inter);
  const containment = inter / Math.min(A.size, B.size);
  return Math.max(jaccard, containment >= 1 && Math.min(A.size, B.size) >= 2 ? 0.85 : 0);
}

export function isDuplicateEvent(a: Activity, b: Activity): boolean {
  const sa = a.event?.start;
  const sb = b.event?.start;
  if (!sa || !sb) return false;
  if (nzDate(sa) !== nzDate(sb)) return false;
  if (Math.abs(new Date(sa).getTime() - new Date(sb).getTime()) > 90 * 60000) return false;
  if (titleSimilarity(a.name, b.name) < 0.6) return false;
  if (!a.location.approximate && !b.location.approximate && haversineKm(a.location, b.location) > 0.5) return false;
  if (a.event?.venue && b.event?.venue && titleSimilarity(a.event.venue, b.event.venue) < 0.3 && a.location.approximate && b.location.approximate)
    return false;
  return true;
}

const TRUST: Record<Activity["origin"], number> = { feed: 4, import: 3, user: 3, catalogue: 2, demo: 0 };

function richness(a: Activity): number {
  return (
    TRUST[a.origin] * 10 +
    (a.costNZD ? 2 : 0) +
    (a.location.approximate ? 0 : 2) +
    (a.event?.end ? 1 : 0) +
    (a.description.length > 40 ? 1 : 0)
  );
}

export function mergeEvents(a: Activity, b: Activity): Activity {
  const [win, lose] = richness(a) >= richness(b) ? [a, b] : [b, a];
  const sources = [...win.sources];
  for (const s of lose.sources) if (!sources.some((x) => x.url === s.url && x.label === s.label)) sources.push(s);
  return {
    ...win,
    description: win.description || lose.description,
    costNZD: win.costNZD ?? lose.costNZD,
    categories: [...new Set([...win.categories, ...lose.categories])],
    sources,
    event: win.event
      ? {
          ...win.event,
          end: win.event.end ?? lose.event?.end,
          ticketUrl: win.event.ticketUrl ?? lose.event?.ticketUrl,
          priceText: win.event.priceText ?? lose.event?.priceText ?? null,
          status: win.event.status === "cancelled" || lose.event?.status === "cancelled" ? "cancelled" : win.event.status,
          externalIds: [...new Set([...(win.event.externalIds ?? []), ...(lose.event?.externalIds ?? [])])],
        }
      : win.event,
  };
}

export function dedupeEvents(events: Activity[]): Activity[] {
  const out: Activity[] = [];
  for (const e of events) {
    const idx = out.findIndex(
      (x) => x.id === e.id || (x.event?.externalIds ?? []).some((id) => (e.event?.externalIds ?? []).includes(id)) || isDuplicateEvent(x, e),
    );
    if (idx === -1) out.push(e);
    else out[idx] = mergeEvents(out[idx]!, e);
  }
  return out;
}
