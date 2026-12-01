import type { WeatherSnapshot } from "../domain/types";
import { addDays, fromNzLocal, nzDate } from "../time/nz";
import { hashString, mulberry32 } from "../util/random";

/**
 * Deterministic synthetic forecast used ONLY when the user enables demo weather
 * (e.g. offline development). Always flagged `isDemo` and labelled in the UI.
 */
export function demoForecast(meta: { id: string; label: string; lat: number; lon: number }, start = nzDate()): WeatherSnapshot {
  const rand = mulberry32(hashString(meta.id + start));
  const hourly: WeatherSnapshot["hourly"] = [];
  const daily: WeatherSnapshot["daily"] = [];
  for (let d = 0; d < 7; d++) {
    const date = addDays(start, d);
    const wet = rand() < 0.35;
    const windy = rand() < 0.3;
    const base = 14 + rand() * 8;
    for (let hr = 0; hr < 24; hr++) {
      const t = fromNzLocal(date, `${String(hr).padStart(2, "0")}:00`).toISOString();
      hourly.push({
        time: t,
        temperatureC: Math.round((base + 5 * Math.sin(((hr - 9) / 24) * 2 * Math.PI)) * 10) / 10,
        precipitationProbability: wet ? 60 + Math.round(rand() * 30) : Math.round(rand() * 20),
        precipitationMm: wet ? Math.round(rand() * 30) / 10 : 0,
        windKmh: windy ? 35 + Math.round(rand() * 25) : 8 + Math.round(rand() * 15),
        gustKmh: windy ? 60 + Math.round(rand() * 30) : 20 + Math.round(rand() * 15),
        weatherCode: wet ? 61 : rand() < 0.5 ? 1 : 3,
        isDay: hr >= 6 && hr <= 20,
      });
    }
    daily.push({
      date,
      sunrise: fromNzLocal(date, "05:50").toISOString(),
      sunset: fromNzLocal(date, "20:50").toISOString(),
      tempMaxC: Math.round(base + 5),
      tempMinC: Math.round(base - 5),
      precipitationProbabilityMax: wet ? 85 : 15,
      precipitationSumMm: wet ? 6 : 0,
      windMaxKmh: windy ? 55 : 22,
      gustMaxKmh: windy ? 85 : 35,
      weatherCode: wet ? 61 : 2,
    });
  }
  return { ...meta, provider: "Demo (synthetic)", fetchedAt: new Date().toISOString(), current: null, hourly, daily, warnings: [], isDemo: true };
}
