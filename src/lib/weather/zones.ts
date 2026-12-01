import type { WeatherZoneId } from "../domain/types";

/**
 * Representative forecast points. Activities reference a zone so we can fetch
 * destination weather with a handful of requests rather than one per activity.
 */
export const WEATHER_ZONES: Record<WeatherZoneId, { label: string; lat: number; lon: number; alpine: boolean }> = {
  christchurch: { label: "Christchurch", lat: -43.531, lon: 172.6365, alpine: false },
  "port-hills": { label: "Port Hills", lat: -43.595, lon: 172.68, alpine: false },
  "banks-peninsula": { label: "Banks Peninsula", lat: -43.75, lon: 172.95, alpine: false },
  "selwyn-plains": { label: "Selwyn plains", lat: -43.65, lon: 172.4, alpine: false },
  craigieburn: { label: "Castle Hill / Craigieburn", lat: -43.2, lon: 171.73, alpine: true },
  "arthurs-pass": { label: "Arthur's Pass", lat: -42.94, lon: 171.56, alpine: true },
  "north-canterbury": { label: "North Canterbury", lat: -43.13, lon: 172.45, alpine: false },
  hanmer: { label: "Hanmer Springs", lat: -42.52, lon: 172.83, alpine: false },
  kaikoura: { label: "Kaikōura", lat: -42.4, lon: 173.68, alpine: false },
  "mid-canterbury-alps": { label: "Mt Hutt / Rakaia", lat: -43.5, lon: 171.6, alpine: true },
  mackenzie: { label: "Mackenzie / Aoraki", lat: -43.95, lon: 170.4, alpine: true },
  "west-coast": { label: "West Coast", lat: -42.45, lon: 171.2, alpine: false },
  elsewhere: { label: "Your location", lat: -43.531, lon: 172.6365, alpine: false },
};

/** Forecasts older than this are shown as stale. */
export const WEATHER_STALE_MS = 3 * 60 * 60 * 1000;
/** Forecasts older than this are not used for scoring at all. */
export const WEATHER_EXPIRED_MS = 36 * 60 * 60 * 1000;

export type Freshness = "fresh" | "stale" | "expired";

export function freshness(fetchedAt: string, now = Date.now()): Freshness {
  const age = now - new Date(fetchedAt).getTime();
  if (age > WEATHER_EXPIRED_MS) return "expired";
  if (age > WEATHER_STALE_MS) return "stale";
  return "fresh";
}
