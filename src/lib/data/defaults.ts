import type { RecommendationRequest, UserPreferences } from "../domain/types";
import { DEFAULT_WEIGHTS } from "../engine/weights";
import { CHRISTCHURCH } from "../geo/distance";
import { nzDate, nzTime } from "../time/nz";

/** Starting preferences tuned to the profile in the brief; all editable in Profile. */
export function defaultPreferences(now = new Date().toISOString()): UserPreferences {
  return {
    id: "me",
    displayName: "",
    home: { ...CHRISTCHURCH },
    interests: {
      hiking: 2,
      waterfalls: 2,
      scenic: 2,
      "road-trip": 2,
      "day-trip": 2,
      getaway: 1.5,
      fitness: 1.5,
      tech: 2,
      music: 1.5,
      festivals: 1.5,
      sport: 1.5,
      social: 1.5,
      games: 1.5,
      workshops: 1.5,
      walking: 1,
      nature: 1,
      adventure: 1.5,
      "mountain-biking": 1,
      food: 1,
      beach: 1,
      volunteering: 1,
      markets: 0.5,
      museums: 0.5,
      culture: 0.5,
      relaxing: 0.5,
      swimming: 0.5,
      snow: 0.5,
      "water-sports": 0.5,
      camping: 1,
    },
    curious: ["snow", "water-sports", "volunteering"],
    favouriteActivityIds: [],
    dislikedActivityIds: [],
    favouriteLocations: [],
    fitness: 3,
    weights: { ...DEFAULT_WEIGHTS },
    defaults: {
      maxBudget: 60,
      strictBudget: true,
      maxTravelMinutes: 90,
      energy: "medium",
      company: "solo",
      meetNewPeople: false,
      transport: "car",
      setting: "any",
      novelty: "any",
    },
    learningEnabled: true,
    learnedOverrides: {},
    diversity: 0.5,
    theme: "system",
    updatedAt: now,
  };
}

/** Build a request from saved defaults for "now until this evening". */
export function requestFromDefaults(prefs: UserPreferences, nowMs = Date.now()): RecommendationRequest {
  const d = prefs.defaults;
  const date = nzDate(nowMs);
  const rounded = Math.ceil(nowMs / (15 * 60000)) * 15 * 60000;
  const start = nzTime(rounded);
  const endHour = Math.max(Number(start.slice(0, 2)) + 3, 21);
  return {
    date,
    startTime: start,
    endTime: endHour >= 24 ? "23:59" : `${String(endHour).padStart(2, "0")}:00`,
    maxBudget: d.maxBudget,
    strictBudget: d.strictBudget,
    maxTravelMinutes: d.maxTravelMinutes,
    energy: d.energy,
    difficulty: { min: 1, max: d.energy === "low" ? 2 : d.energy === "medium" ? 4 : 5 },
    setting: d.setting,
    company: d.company,
    meetNewPeople: d.meetNewPeople,
    categories: [],
    transport: d.transport,
    novelty: d.novelty,
    origin: prefs.home,
  };
}
