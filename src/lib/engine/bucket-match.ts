/**
 * Highlight bucket-list items whose conditions line up: season, weather, budget, location.
 */
import type { Activity, BucketListItem, WeatherSnapshot } from "../domain/types";
import { estimateTravel } from "../geo/distance";
import type { LatLon } from "../domain/types";
import { seasonOf } from "../time/nz";
import { isWetCode } from "../weather/codes";

export interface BucketAlignment {
  item: BucketListItem;
  aligned: boolean;
  reasons: string[];
  blockers: string[];
}

export function bucketAlignment(
  item: BucketListItem,
  opts: { date: string; budget: number; origin: LatLon; maxTravelMinutes: number; weather?: WeatherSnapshot | null; activitiesById: Map<string, Activity> },
): BucketAlignment {
  const reasons: string[] = [];
  const blockers: string[] = [];
  if (item.status === "done") return { item, aligned: false, reasons, blockers: ["Already done"] };
  const season = seasonOf(opts.date);
  if (item.preferredSeasons.length) {
    if (item.preferredSeasons.includes(season)) reasons.push(`It's ${season}`);
    else blockers.push(`Best in ${item.preferredSeasons.join("/")}`);
  }
  if (item.estimatedCostNZD != null) {
    if (item.estimatedCostNZD <= opts.budget) reasons.push("Fits your budget");
    else blockers.push(`~$${item.estimatedCostNZD} is over budget`);
  }
  const related = item.relatedActivityIds.map((id) => opts.activitiesById.get(id)).find(Boolean);
  const loc = item.location ?? related?.location ?? null;
  if (loc) {
    const t = estimateTravel(opts.origin, { ...loc, driveMinutesFromChristchurch: related?.driveMinutesFromChristchurch }, "car");
    if (t.minutes <= opts.maxTravelMinutes) reasons.push(`~${t.minutes} min away`);
    else blockers.push("Too far for your usual travel range");
  }
  const day = opts.weather?.daily.find((d) => d.date === opts.date);
  if (day && item.idealWeather !== "any") {
    const wet = (day.precipitationProbabilityMax ?? 0) >= 50 || isWetCode(day.weatherCode);
    const windy = (day.gustMaxKmh ?? 0) >= 60;
    const ok =
      item.idealWeather === "dry" ? !wet : item.idealWeather === "clear" ? !wet && (day.weatherCode ?? 3) <= 2 : item.idealWeather === "calm" ? !windy && !wet : (day.weatherCode ?? 0) >= 71 && (day.weatherCode ?? 0) <= 86;
    if (ok) reasons.push(`Forecast is ${item.idealWeather}`);
    else blockers.push(`Forecast isn't ${item.idealWeather}`);
  }
  return { item, aligned: blockers.length === 0 && reasons.length >= 2, reasons, blockers };
}
