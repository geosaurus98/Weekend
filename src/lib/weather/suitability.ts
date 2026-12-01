/**
 * Weather suitability scoring for an activity over a time window.
 *
 * This is a *comfort and enjoyment* heuristic only. It never asserts that any
 * outdoor activity is safe — safety depends on terrain, experience, closures and
 * conditions that a forecast cannot capture.
 */
import type { Activity, HourlyWeather, WeatherSnapshot } from "../domain/types";
import { freshness } from "./zones";
import { isWetCode } from "./codes";

export interface WeatherAssessment {
  /** 0..1 (higher = better conditions for this activity) */
  score: number;
  known: boolean;
  stale: boolean;
  summary: string;
  positives: string[];
  cautions: string[];
  /** Conditions look poor enough that an indoor alternative should be suggested. */
  suggestIndoor: boolean;
  window: { maxRainProb: number | null; totalRainMm: number | null; maxWind: number | null; maxGust: number | null; minTemp: number | null; maxTemp: number | null };
}

export function hoursInWindow(snapshot: WeatherSnapshot, startIso: string, endIso: string): HourlyWeather[] {
  const s = new Date(startIso).getTime() - 30 * 60000;
  const e = new Date(endIso).getTime();
  return snapshot.hourly.filter((h) => {
    const t = new Date(h.time).getTime();
    return t >= s && t <= e;
  });
}

const maxOf = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.max(...v) : null;
};
const minOf = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.min(...v) : null;
};
const sumOf = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

export function assessWeather(
  activity: Activity,
  snapshot: WeatherSnapshot | null | undefined,
  startIso: string,
  endIso: string,
  now = Date.now(),
): WeatherAssessment {
  const profile = activity.weather;
  const empty = { maxRainProb: null, totalRainMm: null, maxWind: null, maxGust: null, minTemp: null, maxTemp: null };

  if (profile.sensitivity === "none") {
    return {
      score: 0.85,
      known: true,
      stale: false,
      summary: "Indoors — weather doesn't matter",
      positives: [],
      cautions: [],
      suggestIndoor: false,
      window: empty,
    };
  }

  const fresh = snapshot ? freshness(snapshot.fetchedAt, now) : "expired";
  const hours = snapshot && fresh !== "expired" ? hoursInWindow(snapshot, startIso, endIso) : [];
  if (!snapshot || hours.length === 0) {
    return {
      score: 0.5,
      known: false,
      stale: fresh !== "fresh",
      summary: "No forecast for this time",
      positives: [],
      cautions: profile.sensitivity === "high" ? ["Check the forecast before you go"] : [],
      suggestIndoor: false,
      window: empty,
    };
  }

  const w = {
    maxRainProb: maxOf(hours.map((h) => h.precipitationProbability)),
    totalRainMm: sumOf(hours.map((h) => h.precipitationMm)),
    maxWind: maxOf(hours.map((h) => h.windKmh)),
    maxGust: maxOf(hours.map((h) => h.gustKmh)),
    minTemp: minOf(hours.map((h) => h.temperatureC)),
    maxTemp: maxOf(hours.map((h) => h.temperatureC)),
  };
  const wetHours = hours.filter((h) => isWetCode(h.weatherCode) || (h.precipitationMm ?? 0) >= 0.5).length;
  const wetFraction = wetHours / hours.length;

  const sensitivityFactor = { low: 0.4, medium: 0.75, high: 1 }[profile.sensitivity];
  let penalty = 0;
  const positives: string[] = [];
  const cautions: string[] = [];

  // Rain
  const rainProb = w.maxRainProb ?? 0;
  const rainMm = w.totalRainMm ?? 0;
  if (rainProb >= 70 || rainMm >= 5 || wetFraction > 0.5) {
    penalty += 0.55;
    cautions.push(`Rain likely (${Math.round(rainProb)}% chance${rainMm ? `, ~${rainMm.toFixed(1)} mm` : ""})`);
  } else if (rainProb >= 40 || rainMm >= 1) {
    penalty += 0.25;
    cautions.push(`Chance of showers (${Math.round(rainProb)}%)`);
  } else if (rainProb <= 15) {
    positives.push("Dry forecast");
  }

  // Wind
  const gust = w.maxGust ?? 0;
  const wind = w.maxWind ?? 0;
  const windWeight = profile.windExposed ? 1 : 0.5;
  if (gust >= 80 || wind >= 50) {
    penalty += 0.5 * windWeight + (profile.windExposed ? 0.1 : 0);
    cautions.push(`Strong winds (gusts ~${Math.round(gust)} km/h)`);
  } else if (gust >= 55 || wind >= 35) {
    penalty += 0.22 * windWeight;
    cautions.push(`Breezy (gusts ~${Math.round(gust)} km/h)`);
  } else if (wind < 20) {
    positives.push("Light winds");
  }

  // Temperature
  if (w.minTemp != null && w.minTemp < 3) {
    penalty += 0.15;
    cautions.push(`Cold (${Math.round(w.minTemp)}°C)`);
  } else if (w.maxTemp != null && w.maxTemp >= 30) {
    penalty += 0.15;
    cautions.push(`Hot (${Math.round(w.maxTemp)}°C) — take extra water`);
  } else if (w.maxTemp != null && w.maxTemp >= 18 && w.maxTemp <= 27) {
    positives.push(`Pleasant ${Math.round(w.maxTemp)}°C`);
  }

  // Beaches & swimming like warmth
  if (activity.categories.includes("beach") || activity.categories.includes("swimming")) {
    if (activity.setting !== "indoor" && w.maxTemp != null && w.maxTemp < 17) penalty += 0.15;
  }

  if (profile.alpine) cautions.push("Mountain forecasts are less certain — check the MetService mountain forecast");
  if (fresh === "stale") cautions.push("Forecast is a few hours old");

  let score = 1 - penalty * sensitivityFactor;
  if (profile.rainyDayFriendly && penalty > 0.2) {
    // Hot pools, waterfalls after rain, cosy spots — bad weather matters less.
    score = Math.max(score, 0.7);
  }
  score = Math.max(0, Math.min(1, score));
  if (profile.alpine) score = Math.min(score, 0.9); // never "perfect" in the mountains

  const summary =
    score >= 0.8 ? "Good conditions forecast" : score >= 0.55 ? "Mixed conditions" : "Poor conditions forecast";
  return {
    score,
    known: true,
    stale: fresh === "stale",
    summary,
    positives,
    cautions,
    suggestIndoor: activity.setting !== "indoor" && score < 0.45,
    window: w,
  };
}

/** How good is the weather overall for *indoor* activities (bad weather → indoor boost)? */
export function badWeatherLevel(snapshot: WeatherSnapshot | null | undefined, startIso: string, endIso: string): number {
  if (!snapshot) return 0;
  const hours = hoursInWindow(snapshot, startIso, endIso);
  if (!hours.length) return 0;
  const rain = maxOf(hours.map((h) => h.precipitationProbability)) ?? 0;
  const gust = maxOf(hours.map((h) => h.gustKmh)) ?? 0;
  return Math.min(1, Math.max(0, (rain - 30) / 60) + Math.max(0, (gust - 50) / 60));
}
