/**
 * Event source adapters. Server-side only (they read secrets from process.env).
 *
 * Each adapter maps a provider response to NormalisedEvent. Field mappings are
 * written defensively: provider schemas change, and anything missing becomes
 * "unknown" rather than a guess. Verify mappings against the provider docs
 * listed in docs/INTEGRATIONS.md before relying on them in production.
 */
import { fromNzLocal } from "../time/nz";
import type { NormalisedEvent } from "./normalise";
import type { CategoryId } from "../domain/types";

export interface EventQuery {
  lat: number;
  lon: number;
  radiusKm: number;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

export interface EventAdapter {
  id: string;
  name: string;
  isConfigured(env: NodeJS.ProcessEnv): boolean;
  fetchEvents(q: EventQuery, env: NodeJS.ProcessEnv, fetchImpl?: typeof fetch): Promise<NormalisedEvent[]>;
}

/* ---------------------------- Eventfinda --------------------------- */

const EF_CATEGORY: [RegExp, CategoryId][] = [
  [/music|concert|gig/i, "music"],
  [/festival/i, "festivals"],
  [/market/i, "markets"],
  [/sport|fitness/i, "sport"],
  [/exhibition|art|museum/i, "museums"],
  [/workshop|class|learning|education/i, "workshops"],
  [/food|wine/i, "food"],
  [/comedy|theatre|performing|film/i, "culture"],
  [/outdoor|adventure/i, "adventure"],
  [/community|meetup|social/i, "social"],
  [/tech|science|business/i, "tech"],
];

function efLocalToIso(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  return m ? fromNzLocal(m[1]!, m[2]!).toISOString() : undefined;
}

export function parseEventfinda(json: unknown, retrievedAt = new Date().toISOString()): NormalisedEvent[] {
  const events = (json as { events?: unknown[] })?.events;
  if (!Array.isArray(events)) return [];
  const out: NormalisedEvent[] = [];
  for (const raw of events) {
    const e = raw as Record<string, unknown>;
    const start = efLocalToIso(e.datetime_start as string);
    if (!start || typeof e.name !== "string") continue;
    const loc = (e.location ?? {}) as Record<string, unknown>;
    const point = (e.point ?? loc.point ?? {}) as { lat?: number; lng?: number };
    const catName = ((e.category as Record<string, unknown>)?.name as string) ?? "";
    const cats = EF_CATEGORY.filter(([re]) => re.test(catName)).map(([, c]) => c);
    out.push({
      sourceId: `eventfinda:${String(e.id ?? e.url_slug ?? e.name)}`,
      title: e.name,
      description: typeof e.description === "string" ? e.description : undefined,
      start,
      end: efLocalToIso(e.datetime_end as string),
      venue: (loc.name as string) ?? (e.location_summary as string) ?? undefined,
      location: typeof point.lat === "number" && typeof point.lng === "number" ? { lat: point.lat, lon: point.lng } : undefined,
      categories: cats.length ? cats : undefined,
      priceText: e.is_free === true ? "Free" : null,
      costNZD: e.is_free === true ? { min: 0, max: 0 } : null,
      url: typeof e.url === "string" ? e.url : undefined,
      ticketUrl: typeof e.url === "string" ? e.url : undefined,
      cancelled: e.is_cancelled === true,
      ageRestriction: typeof e.restrictions === "string" && e.restrictions ? e.restrictions : null,
      source: { label: "Eventfinda", url: typeof e.url === "string" ? e.url : "https://www.eventfinda.co.nz", type: "feed", integrationId: "eventfinda", retrievedAt },
    });
  }
  return out;
}

export const eventfindaAdapter: EventAdapter = {
  id: "eventfinda",
  name: "Eventfinda",
  isConfigured: (env) => Boolean(env.EVENTFINDA_USERNAME && env.EVENTFINDA_PASSWORD),
  async fetchEvents(q, env, fetchImpl = fetch) {
    const params = new URLSearchParams({
      rows: "20",
      point: `${q.lat},${q.lon}`,
      radius: String(q.radiusKm),
      start_date: q.from,
      end_date: q.to,
      order: "date",
    });
    const auth = Buffer.from(`${env.EVENTFINDA_USERNAME}:${env.EVENTFINDA_PASSWORD}`).toString("base64");
    const res = await fetchImpl(`https://api.eventfinda.co.nz/v2/events.json?${params}`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Eventfinda HTTP ${res.status}`);
    return parseEventfinda(await res.json());
  },
};

/* --------------------------- Ticketmaster -------------------------- */

export function parseTicketmaster(json: unknown, retrievedAt = new Date().toISOString()): NormalisedEvent[] {
  const list = (json as { _embedded?: { events?: unknown[] } })?._embedded?.events;
  if (!Array.isArray(list)) return [];
  const out: NormalisedEvent[] = [];
  for (const raw of list) {
    const e = raw as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const startIso: string | undefined = e.dates?.start?.dateTime;
    if (!startIso || typeof e.name !== "string") continue;
    const venue = e._embedded?.venues?.[0];
    const price = e.priceRanges?.[0];
    const seg: string = e.classifications?.[0]?.segment?.name ?? "";
    out.push({
      sourceId: `ticketmaster:${e.id}`,
      title: e.name,
      description: e.info ?? e.pleaseNote,
      start: new Date(startIso).toISOString(),
      venue: venue?.name,
      location:
        venue?.location?.latitude && venue?.location?.longitude
          ? { lat: Number(venue.location.latitude), lon: Number(venue.location.longitude) }
          : undefined,
      categories: /music/i.test(seg) ? ["music"] : /sport/i.test(seg) ? ["sport"] : /arts|theatre/i.test(seg) ? ["culture"] : undefined,
      priceText: price ? `$${price.min}–$${price.max} ${price.currency ?? ""}`.trim() : null,
      costNZD: price && (price.currency ?? "NZD") === "NZD" ? { min: Number(price.min), max: Number(price.max) } : null,
      url: e.url,
      ticketUrl: e.url,
      cancelled: e.dates?.status?.code === "cancelled",
      source: { label: "Ticketmaster", url: e.url ?? "https://www.ticketmaster.co.nz", type: "feed", integrationId: "ticketmaster", retrievedAt },
    });
  }
  return out;
}

export const ticketmasterAdapter: EventAdapter = {
  id: "ticketmaster",
  name: "Ticketmaster Discovery",
  isConfigured: (env) => Boolean(env.TICKETMASTER_API_KEY),
  async fetchEvents(q, env, fetchImpl = fetch) {
    const params = new URLSearchParams({
      apikey: env.TICKETMASTER_API_KEY ?? "",
      latlong: `${q.lat},${q.lon}`,
      radius: String(q.radiusKm),
      unit: "km",
      countryCode: "NZ",
      size: "50",
      sort: "date,asc",
      startDateTime: `${q.from}T00:00:00Z`,
      endDateTime: `${q.to}T23:59:59Z`,
    });
    const res = await fetchImpl(`https://app.ticketmaster.com/discovery/v2/events.json?${params}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`Ticketmaster HTTP ${res.status}`);
    return parseTicketmaster(await res.json());
  },
};

export const EVENT_ADAPTERS: EventAdapter[] = [eventfindaAdapter, ticketmasterAdapter];
