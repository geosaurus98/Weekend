import type { RecommendationRequest, WeatherSnapshot } from "@/lib/domain/types";
import type { EngineContext } from "@/lib/engine/context";
import { defaultPreferences } from "@/lib/data/defaults";
import { CHRISTCHURCH } from "@/lib/geo/distance";
import { fromNzLocal, addDays } from "@/lib/time/nz";

/** A Saturday in summer (NZDT). */
export const SAT = "2026-12-05";
export const NOW = fromNzLocal("2026-12-04", "09:00").getTime();

export function ctx(over: Partial<EngineContext> = {}): EngineContext {
  return {
    now: NOW,
    preferences: defaultPreferences("2026-12-01T00:00:00.000Z"),
    history: [],
    feedback: [],
    saved: [],
    bucket: [],
    weather: {},
    seed: 42,
    ...over,
  };
}

export function req(over: Partial<RecommendationRequest> = {}): RecommendationRequest {
  return {
    date: SAT,
    startTime: "09:00",
    endTime: "17:00",
    maxBudget: 100,
    strictBudget: true,
    maxTravelMinutes: 180,
    energy: "medium",
    difficulty: { min: 1, max: 5 },
    setting: "any",
    company: "solo",
    meetNewPeople: false,
    categories: [],
    transport: "car",
    novelty: "any",
    origin: CHRISTCHURCH,
    ...over,
  };
}

/** Uniform synthetic forecast for testing. */
export function forecast(opts: { rainProb: number; rainMm: number; wind: number; gust: number; temp: number; code: number }, fetchedAt = new Date(NOW).toISOString(), id = "christchurch"): WeatherSnapshot {
  const hourly = [];
  for (let d = -1; d < 7; d++) {
    const date = addDays("2026-12-04", d);
    for (let h = 0; h < 24; h++) {
      hourly.push({
        time: fromNzLocal(date, `${String(h).padStart(2, "0")}:00`).toISOString(),
        temperatureC: opts.temp,
        precipitationProbability: opts.rainProb,
        precipitationMm: opts.rainMm,
        windKmh: opts.wind,
        gustKmh: opts.gust,
        weatherCode: opts.code,
        isDay: h >= 6 && h <= 20,
      });
    }
  }
  return { id, label: id, lat: -43.53, lon: 172.63, provider: "test", fetchedAt, current: null, hourly, daily: [], warnings: [], isDemo: false };
}

export const GOOD = { rainProb: 5, rainMm: 0, wind: 10, gust: 20, temp: 22, code: 1 };
export const BAD = { rainProb: 90, rainMm: 1.5, wind: 45, gust: 85, temp: 9, code: 63 };
