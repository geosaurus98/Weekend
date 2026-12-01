import type { RecommendationRequest } from "../domain/types";
import { addDays, nzDate, nzTime, upcomingFriday, weekdayOf } from "../time/nz";

export interface Preset {
  id: string;
  label: string;
  emoji: string;
  description: string;
  apply: (base: RecommendationRequest, nowMs: number) => RecommendationRequest;
}

const roundUp = (ms: number) => Math.ceil(ms / (15 * 60000)) * 15 * 60000;
const today = (now: number) => nzDate(now);
const nextSaturday = (now: number) => {
  const d = today(now);
  return weekdayOf(d) === "sat" ? d : weekdayOf(d) === "sun" ? d : addDays(upcomingFriday(d), 1);
};
const hourOf = (now: number) => Number(nzTime(now).slice(0, 2));

export const PRESETS: Preset[] = [
  {
    id: "right-now",
    label: "Something right now",
    emoji: "⚡",
    description: "Next 3 hours, close by",
    apply: (b, now) => {
      const s = roundUp(now);
      return { ...b, date: nzDate(s), startTime: nzTime(s), endTime: nzTime(s + 3 * 3600000), endDate: undefined, maxTravelMinutes: Math.min(b.maxTravelMinutes, 30), categories: [] };
    },
  },
  {
    id: "relaxing-afternoon",
    label: "A relaxing afternoon",
    emoji: "☕",
    description: "Low energy, gentle and nearby",
    apply: (b, now) => ({ ...b, date: hourOf(now) >= 16 ? addDays(today(now), 1) : today(now), startTime: "13:00", endTime: "18:00", endDate: undefined, energy: "low", difficulty: { min: 1, max: 2 }, maxTravelMinutes: 45, categories: [] }),
  },
  {
    id: "social-evening",
    label: "A social evening",
    emoji: "🍻",
    description: "With friends, after 6pm",
    apply: (b, now) => ({ ...b, date: hourOf(now) >= 22 ? addDays(today(now), 1) : today(now), startTime: "18:00", endTime: "23:30", endDate: undefined, company: "friends", energy: "medium", difficulty: { min: 1, max: 3 }, maxTravelMinutes: 30, categories: [] }),
  },
  {
    id: "meet-people",
    label: "Meet new people",
    emoji: "👋",
    description: "Groups, clubs, meetups",
    apply: (b, now) => ({ ...b, date: today(now), startTime: hourOf(now) >= 21 ? "08:00" : nzTime(roundUp(now)), endTime: "22:00", endDate: undefined, company: "solo", meetNewPeople: true, categories: [], novelty: "any" }),
  },
  {
    id: "get-outdoors",
    label: "Get outdoors",
    emoji: "🌄",
    description: "Fresh air and views",
    apply: (b, now) => ({ ...b, date: hourOf(now) >= 15 ? addDays(today(now), 1) : today(now), startTime: hourOf(now) >= 15 ? "08:30" : nzTime(roundUp(now)), endTime: "19:00", endDate: undefined, setting: "outdoor", energy: "high", difficulty: { min: 1, max: 4 }, categories: [] }),
  },
  {
    id: "cheap-day-out",
    label: "A cheap day out",
    emoji: "💸",
    description: "Under $20 including travel",
    apply: (b) => ({ ...b, date: nextSaturday(Date.now()), startTime: "09:00", endTime: "18:00", endDate: undefined, maxBudget: 20, strictBudget: true, categories: [] }),
  },
  {
    id: "rainy-day",
    label: "A rainy-day activity",
    emoji: "🌧️",
    description: "Indoors, cosy, or better in the wet",
    apply: (b, now) => ({ ...b, date: today(now), startTime: nzTime(roundUp(now)), endTime: "21:00", endDate: undefined, setting: "indoor", categories: [] }),
  },
  {
    id: "adventurous-weekend",
    label: "An adventurous weekend",
    emoji: "🧗",
    description: "Bigger days, further afield",
    apply: (b, now) => ({ ...b, date: nextSaturday(now), startTime: "07:00", endTime: "19:00", endDate: undefined, energy: "high", difficulty: { min: 3, max: 5 }, maxTravelMinutes: 180, maxBudget: Math.max(b.maxBudget, 150), categories: [] }),
  },
  {
    id: "never-tried",
    label: "Something I've never tried",
    emoji: "✨",
    description: "New categories first",
    apply: (b, now) => ({ ...b, date: today(now), startTime: hourOf(now) >= 20 ? "09:00" : nzTime(roundUp(now)), endTime: "22:00", endDate: undefined, novelty: "new", categories: [] }),
  },
  {
    id: "road-trip",
    label: "A spontaneous road trip",
    emoji: "🚗",
    description: "Hit the road for the day",
    apply: (b, now) => ({ ...b, date: hourOf(now) >= 11 ? addDays(today(now), 1) : today(now), startTime: "08:00", endTime: "20:00", endDate: undefined, transport: "car", maxTravelMinutes: 180, categories: ["road-trip", "day-trip", "scenic", "waterfalls"] }),
  },
  {
    id: "weekend-away",
    label: "A full weekend away",
    emoji: "🧳",
    description: "Saturday morning to Sunday evening",
    apply: (b, now) => {
      const sat = nextSaturday(now);
      const start = weekdayOf(sat) === "sun" ? addDays(sat, 6) : sat;
      return { ...b, date: start, endDate: addDays(start, 1), startTime: "08:00", endTime: "19:00", maxTravelMinutes: 300, maxBudget: Math.max(b.maxBudget, 500), transport: "car", categories: ["getaway", "day-trip", "road-trip"] };
    },
  },
  {
    id: "productive",
    label: "Productive & interesting",
    emoji: "🛠️",
    description: "Learn, build or give back",
    apply: (b, now) => ({ ...b, date: today(now), startTime: hourOf(now) >= 20 ? "09:00" : nzTime(roundUp(now)), endTime: "21:00", endDate: undefined, categories: ["tech", "workshops", "volunteering"] }),
  },
];

export const PRESET_MAP = new Map(PRESETS.map((p) => [p.id, p]));
