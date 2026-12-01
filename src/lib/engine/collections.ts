/** Seasonal & themed collections generated from structured tags, plus manual curation. */
import type { Activity, Season } from "../domain/types";

export interface Collection {
  id: string;
  title: string;
  emoji: string;
  description: string;
  season?: Season;
  match: (a: Activity) => boolean;
  /** Manually curated additions. */
  include?: string[];
}

const has = (a: Activity, ...tags: string[]) => tags.some((t) => a.tags.includes(t));
const cat = (a: Activity, ...c: string[]) => a.categories.some((x) => c.includes(x));

export const COLLECTIONS: Collection[] = [
  { id: "summer-adventures", title: "Summer adventures", emoji: "☀️", season: "summer", description: "Long days, swims and big hikes.", match: (a) => a.setting !== "indoor" && (a.seasons.includes("summer") || cat(a, "beach", "water-sports")) && a.kind !== "event" },
  { id: "autumn-hikes", title: "Autumn hikes", emoji: "🍂", season: "autumn", description: "Crisp, settled days on the trails.", match: (a) => cat(a, "hiking") && (a.seasons.length === 0 || a.seasons.includes("autumn")), include: ["botanic-gardens"] },
  { id: "winter-indoor", title: "Winter indoor activities", emoji: "🧣", season: "winter", description: "Warm, dry and still interesting.", match: (a) => a.setting === "indoor" && a.kind !== "event" },
  { id: "winter-alpine", title: "Winter alpine experiences", emoji: "🏔️", season: "winter", description: "Snow and mountains — with proper preparation.", match: (a) => cat(a, "snow") || (a.weather.alpine && a.seasons.includes("winter")), include: ["hanmer-springs", "arthurs-pass-road-trip"] },
  { id: "spring-exploration", title: "Spring exploration", emoji: "🌸", season: "spring", description: "Blossom, waterfalls in full flow, new places.", match: (a) => a.seasons.includes("spring") || cat(a, "waterfalls") },
  { id: "rainy-day", title: "Rainy-day activities", emoji: "🌧️", description: "Things that don't care about the weather — or are better in it.", match: (a) => a.weather.rainyDayFriendly || a.weather.sensitivity === "none" },
  { id: "long-weekend", title: "Long-weekend road trips", emoji: "🚗", description: "Worth the drive for two or three days.", match: (a) => cat(a, "getaway") || (cat(a, "road-trip") && (a.driveMinutesFromChristchurch ?? 0) >= 120) },
  { id: "free-christchurch", title: "Free Christchurch experiences", emoji: "🆓", description: "Zero dollars, good times.", match: (a) => a.costNZD?.max === 0 && (a.driveMinutesFromChristchurch ?? 99) <= 30 },
  { id: "early-start", title: "Worth waking up early for", emoji: "🌅", description: "Sunrises, quiet trails and morning markets.", match: (a) => has(a, "sunrise", "early-start") || (a.event?.recurrence ? a.event.recurrence.startTime < "09:30" : false) },
  { id: "try-once", title: "Experiences to try at least once", emoji: "✨", description: "Memorable, a little out of the ordinary.", match: (a) => has(a, "bucket-list", "try-something-new", "never-tried") },
  { id: "meet-people", title: "Meet new people", emoji: "👋", description: "Clubs, meetups, volunteering and social sport.", match: (a) => a.social.meetNewPeople },
  { id: "engineering", title: "For the engineer", emoji: "⚙️", description: "Machines, makers, science and infrastructure.", match: (a) => cat(a, "tech") || has(a, "engineering") },
];

export function collectionItems(c: Collection, activities: Activity[]): Activity[] {
  return activities.filter((a) => c.match(a) || (c.include ?? []).includes(a.id));
}
