import { describe, expect, it } from "vitest";
import { buildOpenMeteoUrl, parseOpenMeteo } from "@/lib/weather/open-meteo";
import { freshness } from "@/lib/weather/zones";
import { assessWeather } from "@/lib/weather/suitability";
import { CATALOGUE_BY_ID } from "@/lib/data/catalogue";
import { describeWeatherCode } from "@/lib/weather/codes";
import { BAD, GOOD, NOW, forecast } from "./helpers";
import { fromNzLocal } from "@/lib/time/nz";

describe("Open-Meteo adapter", () => {
  it("builds a request for Pacific/Auckland", () => {
    const u = new URL(buildOpenMeteoUrl(-43.53, 172.63));
    expect(u.searchParams.get("timezone")).toBe("Pacific/Auckland");
    expect(u.searchParams.get("hourly")).toContain("wind_gusts_10m");
  });
  it("parses a response into a snapshot", () => {
    const t = Math.floor(fromNzLocal("2026-12-05", "10:00").getTime() / 1000);
    const s = parseOpenMeteo(
      {
        current: { time: t, temperature_2m: 18, weather_code: 1, wind_speed_10m: 12, precipitation: 0 },
        hourly: { time: [t, t + 3600], temperature_2m: [18, 19], precipitation_probability: [10, 20], precipitation: [0, 0], wind_speed_10m: [12, 14], wind_gusts_10m: [20, 25], weather_code: [1, 2], is_day: [1, 1] },
        daily: { time: [Math.floor(fromNzLocal("2026-12-05", "00:00").getTime() / 1000)], sunrise: [t - 4 * 3600], sunset: [t + 11 * 3600], temperature_2m_max: [22], temperature_2m_min: [12], precipitation_probability_max: [20], precipitation_sum: [0], wind_speed_10m_max: [20], wind_gusts_10m_max: [35], weather_code: [2] },
      },
      { id: "christchurch", label: "Christchurch", lat: -43.53, lon: 172.63 },
    );
    expect(s.hourly.length).toBe(2);
    expect(s.daily[0]!.date).toBe("2026-12-05");
    expect(s.current!.temperatureC).toBe(18);
    expect(s.isDemo).toBe(false);
  });
  it("throws on garbage", () => {
    expect(() => parseOpenMeteo({}, { id: "x", label: "x", lat: 0, lon: 0 })).toThrow();
  });
});

describe("freshness", () => {
  it("labels stale and expired data", () => {
    expect(freshness(new Date(NOW - 60000).toISOString(), NOW)).toBe("fresh");
    expect(freshness(new Date(NOW - 5 * 3600000).toISOString(), NOW)).toBe("stale");
    expect(freshness(new Date(NOW - 48 * 3600000).toISOString(), NOW)).toBe("expired");
  });
  it("adds a staleness caution when scoring with an old forecast", () => {
    const a = CATALOGUE_BY_ID.get("godley-head-loop")!;
    const w = assessWeather(a, forecast(GOOD, new Date(NOW - 5 * 3600000).toISOString()), fromNzLocal("2026-12-05", "10:00").toISOString(), fromNzLocal("2026-12-05", "13:00").toISOString(), NOW);
    expect(w.stale).toBe(true);
    expect(w.cautions.join()).toMatch(/old/);
  });
});

describe("weather assessment", () => {
  const s = fromNzLocal("2026-12-05", "10:00").toISOString();
  const e = fromNzLocal("2026-12-05", "13:00").toISOString();
  it("good weather scores high; bad weather low with reasons", () => {
    const a = CATALOGUE_BY_ID.get("godley-head-loop")!;
    expect(assessWeather(a, forecast(GOOD), s, e, NOW).score).toBeGreaterThan(0.85);
    const bad = assessWeather(a, forecast(BAD), s, e, NOW);
    expect(bad.score).toBeLessThan(0.3);
    expect(bad.cautions.join(" ")).toMatch(/Rain|wind/i);
    expect(bad.suggestIndoor).toBe(true);
  });
  it("wind matters more for exposed activities", () => {
    const windy = forecast({ ...GOOD, wind: 40, gust: 70 });
    const exposed = assessWeather(CATALOGUE_BY_ID.get("godley-head-loop")!, windy, s, e, NOW).score;
    const sheltered = assessWeather(CATALOGUE_BY_ID.get("riccarton-bush")!, windy, s, e, NOW).score;
    expect(sheltered).toBeGreaterThan(exposed);
  });
  it("rainy-day-friendly places hold up in rain", () => {
    expect(assessWeather(CATALOGUE_BY_ID.get("he-puna-taimoana")!, forecast(BAD), s, e, NOW).score).toBeGreaterThanOrEqual(0.7);
  });
  it("describes WMO codes", () => {
    expect(describeWeatherCode(0).label).toBe("Clear");
    expect(describeWeatherCode(95).label).toBe("Thunderstorms");
    expect(describeWeatherCode(null).label).toBe("Unknown");
  });
});
