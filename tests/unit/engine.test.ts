import { describe, expect, it } from "vitest";
import { CATALOGUE, CATALOGUE_BY_ID } from "@/lib/data/catalogue";
import { recommend, diversify } from "@/lib/engine/recommend";
import { normaliseWeights, DEFAULT_WEIGHTS } from "@/lib/engine/weights";
import { surprise } from "@/lib/engine/surprise";
import { PRESETS } from "@/lib/engine/presets";
import { estimateTravel, haversineKm, CHRISTCHURCH } from "@/lib/geo/distance";
import type { Activity } from "@/lib/domain/types";
import { BAD, GOOD, NOW, SAT, ctx, forecast, req } from "./helpers";
import { demoEvents } from "@/lib/events/demo";

const ids = (rs: { activity: Activity }[]) => rs.map((r) => r.activity.id);
const get = (id: string) => CATALOGUE_BY_ID.get(id)!;

describe("weights", () => {
  it("default weights sum to 100", () => {
    expect(Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("normalises custom weights to 100", () => {
    const w = normaliseWeights({ interest: 50, weather: 50, time: 0, budget: 0, travel: 0, social: 0, energy: 0, novelty: 0, season: 0 });
    expect(w.interest).toBeCloseTo(50);
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
  });
  it("falls back to defaults when everything is zero", () => {
    const zero = Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((k) => [k, 0]));
    expect(normaliseWeights(zero)).toEqual(DEFAULT_WEIGHTS);
  });
  it("changing weights changes ranking", () => {
    const base = recommend(CATALOGUE, req(), ctx(), { raw: true }).results;
    const c = ctx();
    c.preferences.weights = { interest: 0, weather: 0, time: 0, budget: 0, travel: 100, social: 0, energy: 0, novelty: 0, season: 0 };
    const travelOnly = recommend(CATALOGUE, req(), c, { raw: true }).results;
    expect(ids(travelOnly).slice(0, 5)).not.toEqual(ids(base).slice(0, 5));
    // With travel-only weighting the top pick is very close by.
    expect(travelOnly[0]!.travel.minutes).toBeLessThanOrEqual(10);
  });
});

describe("hard constraints", () => {
  it("excludes activities that cannot fit into the available time (incl. return travel)", () => {
    const { results, excluded } = recommend(CATALOGUE, req({ startTime: "13:00", endTime: "16:00" }), ctx());
    expect(ids(results)).not.toContain("avalanche-peak");
    const ex = excluded.find((e) => e.activity.id === "avalanche-peak")!;
    expect(ex.reasons.join(" ")).toMatch(/travel|limit|time|daylight/i);
  });
  it("excludes activities over a strict budget, including travel costs", () => {
    const { results, excluded } = recommend(CATALOGUE, req({ maxBudget: 20 }), ctx());
    for (const r of results) expect(r.totalCostEstimate == null || r.totalCostEstimate.min <= 20).toBe(true);
    expect(ids(results)).not.toContain("antarctic-centre");
    expect(excluded.find((e) => e.activity.id === "antarctic-centre")!.reasons.join()).toMatch(/budget/);
  });
  it("keeps over-budget items (scored low) when budget is not strict", () => {
    const { results } = recommend(CATALOGUE, req({ maxBudget: 20, strictBudget: false }), ctx(), { raw: true });
    const ant = results.find((r) => r.activity.id === "antarctic-centre")!;
    expect(ant).toBeTruthy();
    expect(ant.factors.find((f) => f.id === "budget")!.value).toBeLessThan(0.5);
  });
  it("respects the maximum travel time", () => {
    const { results } = recommend(CATALOGUE, req({ maxTravelMinutes: 30 }), ctx());
    for (const r of results) expect(r.travel.minutes).toBeLessThanOrEqual(30);
  });
  it("respects indoor/outdoor preference", () => {
    const indoor = recommend(CATALOGUE, req({ setting: "indoor" }), ctx()).results;
    expect(indoor.every((r) => r.activity.setting !== "outdoor")).toBe(true);
  });
  it("respects max difficulty", () => {
    const easy = recommend(CATALOGUE, req({ difficulty: { min: 1, max: 2 } }), ctx()).results;
    expect(easy.every((r) => (r.activity.difficulty ?? 0) <= 2)).toBe(true);
  });
  it("excludes daylight-only hikes at night", () => {
    const night = recommend(CATALOGUE, req({ startTime: "22:00", endTime: "23:59" }), ctx()).results;
    expect(night.some((r) => r.activity.weather.needsDaylight)).toBe(false);
  });
  it("excludes winter-only snow activities in summer", () => {
    const { excluded } = recommend(CATALOGUE, req(), ctx());
    expect(excluded.find((e) => e.activity.id === "mount-hutt")!.reasons.join()).toMatch(/winter/);
  });
  it("excludes disliked and recently dismissed activities", () => {
    const c = ctx({ feedback: [{ id: "f1", activityId: "botanic-gardens", type: "dismissed", createdAt: new Date(NOW).toISOString() }] });
    c.preferences.dislikedActivityIds = ["sumner-beach"];
    const r = ids(recommend(CATALOGUE, req(), c).results);
    expect(r).not.toContain("botanic-gardens");
    expect(r).not.toContain("sumner-beach");
  });
  it("filters by chosen categories", () => {
    const r = recommend(CATALOGUE, req({ categories: ["waterfalls"] }), ctx()).results;
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((x) => x.activity.categories.includes("waterfalls"))).toBe(true);
  });
  it("public transport excludes places not known to be reachable by bus", () => {
    const r = recommend(CATALOGUE, req({ transport: "public" }), ctx()).results;
    expect(ids(r)).not.toContain("castle-hill");
  });
});

describe("recurring and dated events", () => {
  it("includes a Saturday-morning recurring event on Saturday, flagged unconfirmed", () => {
    const r = recommend(CATALOGUE, req({ startTime: "07:30", endTime: "12:00" }), ctx()).results;
    const parkrun = r.find((x) => x.activity.id === "hagley-parkrun")!;
    expect(parkrun).toBeTruthy();
    expect(parkrun.cautions.map((c) => c.text).join()).toMatch(/confirm/);
  });
  it("does not include it on a Sunday", () => {
    const r = recommend(CATALOGUE, req({ date: "2026-12-06", startTime: "07:30", endTime: "12:00" }), ctx()).results;
    expect(ids(r)).not.toContain("hagley-parkrun");
  });
  it("includes dated events only inside the window and excludes cancelled ones", () => {
    const evs = demoEvents("2026-12-01");
    const gig = evs.find((e) => e.name.includes("Indie"))!;
    const inWindow = recommend([gig], req({ startTime: "18:00", endTime: "23:59", maxBudget: 100 }), ctx()).results;
    expect(inWindow.length).toBe(1);
    expect(inWindow[0]!.bonuses.some((b) => /window/.test(b.label))).toBe(true);
    const outWindow = recommend([gig], req({ startTime: "08:00", endTime: "12:00" }), ctx()).results;
    expect(outWindow.length).toBe(0);
    const cancelled = { ...gig, event: { ...gig.event!, status: "cancelled" as const } };
    expect(recommend([cancelled], req({ startTime: "18:00", endTime: "23:59" }), ctx()).results.length).toBe(0);
  });
});

describe("weather suitability", () => {
  it("scores outdoor activities lower in bad weather and suggests indoor alternatives", () => {
    const good = recommend(CATALOGUE, req(), ctx({ weather: { "port-hills": forecast(GOOD) } }), { raw: true }).results;
    const bad = recommend(CATALOGUE, req(), ctx({ weather: { "port-hills": forecast(BAD) } }), { raw: true }).results;
    const g = good.find((r) => r.activity.id === "godley-head-loop")!;
    const b = bad.find((r) => r.activity.id === "godley-head-loop")!;
    expect(b.score).toBeLessThan(g.score);
    expect(b.cautions.map((c) => c.text).join(" ")).toMatch(/indoor alternative/);
  });
  it("boosts indoor activities when the weather is bad", () => {
    const c = ctx({ weather: { christchurch: forecast(BAD) } });
    const r = recommend(CATALOGUE, req(), c, { raw: true }).results;
    const top10 = r.slice(0, 10);
    expect(top10.filter((x) => x.activity.setting === "indoor").length).toBeGreaterThanOrEqual(5);
  });
  it("treats missing weather as unknown, not a perfect match", () => {
    const r = recommend(CATALOGUE, req(), ctx(), { raw: true }).results.find((x) => x.activity.id === "godley-head-loop")!;
    const w = r.factors.find((f) => f.id === "weather")!;
    expect(w.known).toBe(false);
    expect(w.value).toBeLessThanOrEqual(0.5);
  });
  it("ignores expired forecasts", () => {
    const old = forecast(GOOD, new Date(NOW - 3 * 86400000).toISOString(), "port-hills");
    const r = recommend(CATALOGUE, req(), ctx({ weather: { "port-hills": old } }), { raw: true }).results.find((x) => x.activity.id === "godley-head-loop")!;
    expect(r.factors.find((f) => f.id === "weather")!.known).toBe(false);
  });
  it("never rates alpine weather as perfect and always adds a safety caution", () => {
    const c = ctx({ weather: { "arthurs-pass": forecast(GOOD, new Date(NOW).toISOString(), "arthurs-pass") } });
    const r = recommend(CATALOGUE, req({ startTime: "07:00", endTime: "19:00" }), c, { raw: true }).results.find((x) => x.activity.id === "avalanche-peak")!;
    expect(r.factors.find((f) => f.id === "weather")!.value).toBeLessThanOrEqual(0.9);
    expect(r.cautions.map((x) => x.text).join(" ")).toMatch(/official/i);
  });
  it("uses home weather for zones without a forecast, labelled", () => {
    const r = recommend(CATALOGUE, req(), ctx({ weather: { christchurch: forecast(GOOD) } }), { raw: true }).results.find((x) => x.activity.id === "rakaia-gorge-walkway")!;
    expect(r.cautions.map((c) => c.text).join()).toMatch(/home forecast/);
  });
});

describe("unknown information", () => {
  it("scores unknown cost conservatively and flags it", () => {
    const r = recommend(CATALOGUE, req(), ctx(), { raw: true }).results.find((x) => x.activity.id === "canterbury-museum")!;
    const b = r.factors.find((f) => f.id === "budget")!;
    expect(b.known).toBe(false);
    expect(b.value).toBeLessThan(1);
    expect(r.cautions.map((c) => c.text).join()).toMatch(/Cost unknown/);
  });
  it("scores unknown duration conservatively", () => {
    const a: Activity = { ...get("botanic-gardens"), id: "x", durationHours: null, openingHours: null };
    const r = recommend([a], req(), ctx(), { raw: true }).results[0]!;
    expect(r.factors.find((f) => f.id === "time")!.known).toBe(false);
    expect(r.factors.find((f) => f.id === "time")!.value).toBeLessThanOrEqual(0.5);
  });
  it("flags unknown difficulty", () => {
    const a: Activity = { ...get("botanic-gardens"), id: "y", difficulty: null };
    const r = recommend([a], req(), ctx(), { raw: true }).results[0]!;
    expect(r.factors.find((f) => f.id === "energy")!.known).toBe(false);
  });
});

describe("novelty and learning", () => {
  it("prefers never-done activities and rewards highly rated favourites in 'familiar' mode", () => {
    const history = [
      { id: "h1", activityId: "rapaki-track", title: "Rapaki", date: "2026-11-01", categories: ["hiking" as const], locationName: "", lat: null, lon: null, people: "", actualCostNZD: 0, actualDurationHours: 2, enjoyment: 5, difficulty: 3, socialRating: null, wouldRepeat: "yes" as const, outdoors: true, social: false, photos: [], notes: "", createdAt: "", updatedAt: "" },
    ];
    const n = (mode: "any" | "familiar" | "new") =>
      recommend(CATALOGUE, req({ novelty: mode }), ctx({ history }), { raw: true }).results.find((r) => r.activity.id === "rapaki-track")!.factors.find((f) => f.id === "novelty")!.value;
    expect(n("any")).toBeLessThan(0.6);
    expect(n("familiar")).toBeGreaterThan(0.9);
    expect(n("new")).toBeLessThan(n("any"));
  });
  it("learns from ratings but not from absence", async () => {
    const { learnCategoryAffinities } = await import("@/lib/engine/learning");
    const c = ctx({
      history: [{ id: "h", activityId: null, title: "Gig", date: "2026-11-01", categories: ["music"], locationName: "", lat: null, lon: null, people: "", actualCostNZD: null, actualDurationHours: null, enjoyment: 1, difficulty: null, socialRating: null, wouldRepeat: "no", outdoors: false, social: true, photos: [], notes: "", createdAt: "", updatedAt: "" }],
    });
    const learned = learnCategoryAffinities(c, CATALOGUE_BY_ID);
    expect(learned.get("music")!.adjustment).toBeLessThan(0);
    expect(learned.has("hiking")).toBe(false);
    c.preferences.learningEnabled = false;
    expect(learnCategoryAffinities(c, CATALOGUE_BY_ID).size).toBe(0);
  });
  it("highlights bucket-list activities", () => {
    const bucket = [{ id: "b", name: "See Devils Punchbowl", description: "", type: "place" as const, category: null, priority: "high" as const, estimatedCostNZD: null, estimatedDurationHours: null, location: null, preferredSeasons: [], idealWeather: "any" as const, requirements: "", targetDate: null, notes: "", relatedActivityIds: ["devils-punchbowl"], status: "idea" as const, completedAt: null, createdAt: "", updatedAt: "" }];
    const r = recommend(CATALOGUE, req({ startTime: "08:00", endTime: "18:00" }), ctx({ bucket }), { raw: true }).results.find((x) => x.activity.id === "devils-punchbowl")!;
    expect(r.bonuses.some((b) => /bucket/i.test(b.label))).toBe(true);
    expect(r.reasons[0]!.text).toMatch(/bucket list/);
  });
});

describe("explanations, determinism and diversity", () => {
  it("returns 0-100 scores with reasons", () => {
    const { results } = recommend(CATALOGUE, req(), ctx(), { limit: 10 });
    for (const r of results) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
      expect(r.reasons.length).toBeGreaterThan(0);
    }
  });
  it("is deterministic for the same seed", () => {
    const a = ids(recommend(CATALOGUE, req(), ctx({ seed: 7 })).results);
    const b = ids(recommend(CATALOGUE, req(), ctx({ seed: 7 })).results);
    expect(a).toEqual(b);
  });
  it("diversity spreads primary categories in the top results", () => {
    const raw = recommend(CATALOGUE, req(), ctx(), { raw: true }).results;
    const div = diversify(raw, 1, 1);
    const distinct = (rs: typeof raw) => new Set(rs.slice(0, 8).map((r) => r.activity.categories[0])).size;
    expect(distinct(div)).toBeGreaterThanOrEqual(distinct(raw));
    expect(distinct(div)).toBeGreaterThanOrEqual(5);
  });
  it("rotates recently shown activities down", () => {
    const raw = recommend(CATALOGUE, req(), ctx(), { raw: true }).results;
    const top = raw[0]!.activity.id;
    const rotated = diversify(raw, 1, 1, [top]);
    expect(ids(rotated).indexOf(top)).toBeGreaterThan(0);
  });
  it("diversity 0 keeps score order", () => {
    const raw = recommend(CATALOGUE, req(), ctx(), { raw: true }).results;
    expect(ids(diversify(raw, 0, 1))).toEqual(ids(raw));
  });
});

describe("travel estimates", () => {
  it("never treats straight-line distance as driving distance", () => {
    const akaroa = get("akaroa-day-trip");
    const t = estimateTravel({ lat: -43.4, lon: 172.4 }, akaroa.location);
    expect(t.km).toBeGreaterThan(haversineKm({ lat: -43.4, lon: 172.4 }, akaroa.location));
    expect(t.method).toBe("heuristic");
    expect(t.approximate).toBe(true);
  });
  it("uses curated drive times from central Christchurch", () => {
    const t = estimateTravel(CHRISTCHURCH, { ...get("akaroa-day-trip").location, driveMinutesFromChristchurch: 85 });
    expect(t.method).toBe("curated");
    expect(t.minutes).toBeGreaterThanOrEqual(80);
  });
});

describe("surprise me & presets", () => {
  it("only picks feasible activities", () => {
    for (let seed = 1; seed < 30; seed++) {
      const r = req({ maxBudget: 10, maxTravelMinutes: 30, startTime: "10:00", endTime: "13:00" });
      const { pick } = surprise(CATALOGUE, r, ctx(), { seed, stretch: 0.5 });
      expect(pick).not.toBeNull();
      expect(pick!.travel.minutes).toBeLessThanOrEqual(30);
      expect(pick!.totalCostEstimate == null || pick!.totalCostEstimate.min <= 10).toBe(true);
    }
  });
  it("returns null when nothing fits", () => {
    expect(surprise(CATALOGUE, req({ startTime: "10:00", endTime: "10:20" }), ctx(), { seed: 1 }).pick).toBeNull();
  });
  it("every preset yields a valid request and at least one result", () => {
    for (const p of PRESETS) {
      const r = p.apply(req(), NOW);
      expect(r.date >= "2026-12-04").toBe(true);
      const { results } = recommend(CATALOGUE, r, ctx());
      expect(results.length, p.id).toBeGreaterThan(0);
    }
  });
  it("weekend-away preset spans two days and can include getaways", () => {
    const r = PRESETS.find((p) => p.id === "weekend-away")!.apply(req(), NOW);
    expect(r.endDate).toBeDefined();
    const res = recommend(CATALOGUE, r, ctx()).results;
    expect(res.some((x) => x.activity.categories.includes("getaway"))).toBe(true);
  });
  it("SAT constant is a Saturday", async () => {
    const { weekdayOf } = await import("@/lib/time/nz");
    expect(weekdayOf(SAT)).toBe("sat");
  });
});
