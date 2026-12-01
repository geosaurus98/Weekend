/**
 * Open-Meteo forecast adapter (https://open-meteo.com).
 * Free for non-commercial use, no API key. Attribution: "Weather data by Open-Meteo.com" (CC BY 4.0).
 * This module only parses/builds requests — the fetch happens in the server route
 * (`/api/weather`) so it can be cached and swapped for another provider.
 */
import type { WeatherSnapshot } from "../domain/types";

export const OPEN_METEO_DEFAULT = "https://api.open-meteo.com/v1/forecast";

export function buildOpenMeteoUrl(lat: number, lon: number, base = OPEN_METEO_DEFAULT): string {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "Pacific/Auckland",
    timeformat: "unixtime",
    forecast_days: "7",
    current: "temperature_2m,weather_code,wind_speed_10m,precipitation",
    hourly:
      "temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,weather_code,is_day",
    daily:
      "sunrise,sunset,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,weather_code",
  });
  return `${base}?${params.toString()}`;
}

type Num = number | null;
interface OpenMeteoResponse {
  current?: { time: number; temperature_2m?: Num; weather_code?: Num; wind_speed_10m?: Num; precipitation?: Num };
  hourly?: {
    time: number[];
    temperature_2m?: Num[];
    precipitation_probability?: Num[];
    precipitation?: Num[];
    wind_speed_10m?: Num[];
    wind_gusts_10m?: Num[];
    weather_code?: Num[];
    is_day?: Num[];
  };
  daily?: {
    time: number[];
    sunrise?: Num[];
    sunset?: Num[];
    temperature_2m_max?: Num[];
    temperature_2m_min?: Num[];
    precipitation_probability_max?: Num[];
    precipitation_sum?: Num[];
    wind_speed_10m_max?: Num[];
    wind_gusts_10m_max?: Num[];
    weather_code?: Num[];
  };
}

const iso = (unix: number | null | undefined) => (unix == null ? null : new Date(unix * 1000).toISOString());
const at = <T,>(arr: T[] | undefined, i: number): T | null => (arr ? (arr[i] ?? null) : null);

/** Convert an Open-Meteo response into our provider-neutral snapshot. */
export function parseOpenMeteo(
  json: unknown,
  meta: { id: string; label: string; lat: number; lon: number },
  fetchedAt = new Date().toISOString(),
): WeatherSnapshot {
  const r = json as OpenMeteoResponse;
  if (!r || typeof r !== "object" || !r.hourly || !Array.isArray(r.hourly.time)) {
    throw new Error("Unexpected weather response");
  }
  const h = r.hourly;
  const d = r.daily;
  const dateOf = (unix: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date(unix * 1000));
  return {
    ...meta,
    provider: "Open-Meteo",
    fetchedAt,
    isDemo: false,
    warnings: [],
    current: r.current
      ? {
          time: iso(r.current.time)!,
          temperatureC: r.current.temperature_2m ?? null,
          windKmh: r.current.wind_speed_10m ?? null,
          precipitationMm: r.current.precipitation ?? null,
          weatherCode: r.current.weather_code ?? null,
        }
      : null,
    hourly: h.time.map((t, i) => ({
      time: iso(t)!,
      temperatureC: at(h.temperature_2m, i),
      precipitationProbability: at(h.precipitation_probability, i),
      precipitationMm: at(h.precipitation, i),
      windKmh: at(h.wind_speed_10m, i),
      gustKmh: at(h.wind_gusts_10m, i),
      weatherCode: at(h.weather_code, i),
      isDay: at(h.is_day, i) == null ? null : at(h.is_day, i) === 1,
    })),
    daily: (d?.time ?? []).map((t, i) => ({
      date: dateOf(t),
      sunrise: iso(at(d?.sunrise, i)),
      sunset: iso(at(d?.sunset, i)),
      tempMaxC: at(d?.temperature_2m_max, i),
      tempMinC: at(d?.temperature_2m_min, i),
      precipitationProbabilityMax: at(d?.precipitation_probability_max, i),
      precipitationSumMm: at(d?.precipitation_sum, i),
      windMaxKmh: at(d?.wind_speed_10m_max, i),
      gustMaxKmh: at(d?.wind_gusts_10m_max, i),
      weatherCode: at(d?.weather_code, i),
    })),
  };
}
