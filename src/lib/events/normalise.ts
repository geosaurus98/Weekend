import type { Activity, ActivitySource, CategoryId, Location } from "../domain/types";
import { ActivitySchema } from "../domain/types";
import { CHRISTCHURCH } from "../geo/distance";
import { slugify } from "../util/id";

/** Provider-neutral event shape that every adapter produces. */
export interface NormalisedEvent {
  sourceId: string; // e.g. "eventfinda:12345"
  title: string;
  description?: string;
  start: string; // ISO instant
  end?: string;
  venue?: string;
  location?: Partial<Location>;
  categories?: CategoryId[];
  priceText?: string | null;
  costNZD?: { min: number; max: number } | null;
  url?: string;
  ticketUrl?: string;
  cancelled?: boolean;
  ageRestriction?: string | null;
  source: ActivitySource;
  isDemo?: boolean;
}

const KEYWORDS: [RegExp, CategoryId][] = [
  [/\b(gig|concert|band|dj|live music|orchestra|choir|jazz|rock|hip ?hop)\b/i, "music"],
  [/\bfestival\b/i, "festivals"],
  [/\bmarket\b/i, "markets"],
  [/\b(board ?game|card game|trivia|quiz|d&d|tabletop)\b/i, "games"],
  [/\b(hike|tramp|walk(ing)? group|trail run)\b/i, "hiking"],
  [/\b(workshop|class|course|lesson|masterclass)\b/i, "workshops"],
  [/\b(robot\w*|electronic\w*|engineer\w*|tech\w*|coding|developer\w*|maker\w*|arduino|raspberry pi|hackathon|ai|startup\w*)\b/i, "tech"],
  [/\b(volunteer|planting|clean[- ]?up|working bee)\b/i, "volunteering"],
  [/\b(basketball|football|rugby|netball|cricket|sport|tournament)\b/i, "sport"],
  [/\b(exhibition|gallery|museum|art)\b/i, "museums"],
  [/\b(theatre|comedy|film|cinema|dance|ballet|opera)\b/i, "culture"],
  [/\b(food|wine|beer|dinner|tasting|brunch)\b/i, "food"],
  [/\b(yoga|fitness|run|bootcamp|crossfit)\b/i, "fitness"],
  [/\b(meetup|social|networking|mixer)\b/i, "social"],
];

export function guessCategories(text: string): CategoryId[] {
  const found = KEYWORDS.filter(([re]) => re.test(text)).map(([, c]) => c);
  return found.length ? [...new Set(found)] : ["social"];
}

export function eventToActivity(e: NormalisedEvent, now = new Date().toISOString()): Activity {
  const cats = e.categories?.length ? e.categories : guessCategories(`${e.title} ${e.description ?? ""}`);
  const durH = e.end ? Math.max(0.5, (new Date(e.end).getTime() - new Date(e.start).getTime()) / 3600000) : null;
  const loc: Location = {
    ...CHRISTCHURCH,
    name: e.venue ?? e.location?.name ?? "Venue TBC",
    region: e.location?.region ?? "Christchurch",
    ...(e.location?.lat != null && e.location?.lon != null ? { lat: e.location.lat, lon: e.location.lon, approximate: false } : { approximate: true }),
    weatherZone: e.location?.weatherZone ?? "christchurch",
  };
  const outdoorish = /\b(outdoor|park|beach|market|festival|hike|walk|run|planting)\b/i.test(`${e.title} ${e.description ?? ""}`);
  return ActivitySchema.parse({
    id: `ev-${slugify(e.sourceId)}`,
    name: e.title,
    summary: (e.description ?? "").replace(/\s+/g, " ").slice(0, 180),
    description: e.description ?? "",
    kind: "event",
    categories: cats,
    tags: e.isDemo ? ["demo"] : [],
    location: loc,
    setting: outdoorish ? "mixed" : "indoor",
    durationHours: durH && durH <= 72 ? { min: Math.min(durH, 3), max: durH } : null,
    costNZD: e.costNZD ?? null,
    difficulty: 1,
    social: { solo: true, friends: true, couples: true, groups: true, meetNewPeople: cats.includes("social") || cats.includes("games") || cats.includes("workshops"), organised: true },
    weather: { sensitivity: outdoorish ? "medium" : "none", windExposed: false, needsDaylight: false, alpine: false, rainyDayFriendly: !outdoorish },
    seasons: [],
    booking: e.ticketUrl ? "recommended" : "unknown",
    driveMinutesFromChristchurch: null,
    publicTransport: false,
    event: {
      start: e.start,
      end: e.end,
      status: e.cancelled ? "cancelled" : "scheduled",
      venue: e.venue ?? null,
      priceText: e.priceText ?? null,
      ticketUrl: e.ticketUrl,
      ageRestriction: e.ageRestriction ?? null,
      availability: null,
      lastChecked: e.source.retrievedAt ?? now,
      externalIds: [e.sourceId],
    },
    sources: [e.source, ...(e.url && e.url !== e.source.url ? [{ label: "Event page", url: e.url, type: e.source.type }] : [])],
    confidence: e.isDemo ? "demo" : e.source.type === "manual" ? "manual" : "verified",
    fieldConfidence: { location: e.location?.lat != null ? "verified" : "unknown", duration: e.end ? "verified" : "unknown", cost: e.costNZD ? "verified" : "unknown" },
    lastVerified: e.isDemo || e.source.type === "manual" ? null : (e.source.retrievedAt ?? now),
    origin: e.isDemo ? "demo" : e.source.type === "manual" ? "user" : "feed",
    createdAt: now,
    updatedAt: now,
  });
}
