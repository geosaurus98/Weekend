/**
 * Client-side weather loading: server route first, then direct Open-Meteo
 * (CORS-enabled) so static deployments still work, then cached snapshots.
 */
import type { Location, WeatherSnapshot, WeatherZoneId } from "../domain/types";
import { buildOpenMeteoUrl, parseOpenMeteo } from "./open-meteo";
import { WEATHER_ZONES } from "./zones";

export interface WeatherPoint {
  id: WeatherZoneId;
  label: string;
  lat: number;
  lon: number;
}

export function zonePoints(home: Location): WeatherPoint[] {
  return (Object.keys(WEATHER_ZONES) as WeatherZoneId[]).map((id) =>
    id === "elsewhere"
      ? { id, label: home.name, lat: home.lat, lon: home.lon }
      : { id, label: WEATHER_ZONES[id].label, lat: WEATHER_ZONES[id].lat, lon: WEATHER_ZONES[id].lon },
  );
}

export async function fetchWeather(points: WeatherPoint[]): Promise<{ snapshots: WeatherSnapshot[]; error: string | null }> {
  const q = points.map((p) => `${p.id}:${p.lat.toFixed(3)}:${p.lon.toFixed(3)}:${encodeURIComponent(p.label)}`).join(",");
  try {
    const res = await fetch(`/api/weather?points=${q}`, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const json = (await res.json()) as { snapshots: WeatherSnapshot[] };
      if (json.snapshots?.length) return { snapshots: json.snapshots, error: null };
    }
  } catch {
    /* fall through to direct */
  }
  const direct = await Promise.allSettled(
    points.map(async (p) => {
      const r = await fetch(buildOpenMeteoUrl(p.lat, p.lon), { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return parseOpenMeteo(await r.json(), p);
    }),
  );
  const snapshots = direct.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
  return { snapshots, error: snapshots.length ? null : "Couldn't reach the weather service" };
}
