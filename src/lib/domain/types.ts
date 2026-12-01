/**
 * Core domain model for Weekend.
 *
 * Validation schemas (Zod) are the source of truth; TypeScript types are inferred.
 * Everything here is framework-agnostic so the engine can be unit-tested directly.
 */
import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

/** How much we trust a piece of information. */
export const ConfidenceSchema = z.enum([
  "verified", // checked against an authoritative source on `lastVerified`
  "estimate", // reasonable estimate (curated knowledge, heuristics) — verify before relying on it
  "unknown", // we have no information
  "manual", // entered by you
  "demo", // fictional demonstration data
]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const RangeSchema = z.object({ min: z.number().nonnegative(), max: z.number().nonnegative() });
export type Range = z.infer<typeof RangeSchema>;

export const LatLonSchema = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export type LatLon = z.infer<typeof LatLonSchema>;

export const SeasonSchema = z.enum(["summer", "autumn", "winter", "spring"]);
export type Season = z.infer<typeof SeasonSchema>;

export const WeekdaySchema = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
export type Weekday = z.infer<typeof WeekdaySchema>;

export const EnergySchema = z.enum(["low", "medium", "high"]);
export type Energy = z.infer<typeof EnergySchema>;

export const TransportSchema = z.enum(["car", "public", "bike", "walk"]);
export type Transport = z.infer<typeof TransportSchema>;

export const CategoryIdSchema = z.enum([
  "hiking",
  "walking",
  "waterfalls",
  "scenic",
  "beach",
  "mountain-biking",
  "swimming",
  "camping",
  "nature",
  "road-trip",
  "day-trip",
  "getaway",
  "markets",
  "festivals",
  "music",
  "sport",
  "fitness",
  "museums",
  "food",
  "social",
  "games",
  "workshops",
  "volunteering",
  "tech",
  "adventure",
  "relaxing",
  "culture",
  "snow",
  "water-sports",
]);
export type CategoryId = z.infer<typeof CategoryIdSchema>;

export const ActivityCategorySchema = z.object({
  id: CategoryIdSchema,
  label: z.string(),
  emoji: z.string(),
  group: z.enum(["outdoors", "social", "culture", "active", "learning", "chill", "trips"]),
});
export type ActivityCategory = z.infer<typeof ActivityCategorySchema>;

/* ------------------------------------------------------------------ */
/* Provenance                                                           */
/* ------------------------------------------------------------------ */

export const ActivitySourceSchema = z.object({
  label: z.string(),
  url: z.string().url().optional(),
  type: z.enum(["official", "operator", "community", "search", "manual", "demo", "feed"]),
  /** For feed-derived records: which integration produced it. */
  integrationId: z.string().optional(),
  retrievedAt: z.string().optional(),
});
export type ActivitySource = z.infer<typeof ActivitySourceSchema>;

/** Fields whose confidence may differ from the record default. */
export const FieldKeySchema = z.enum([
  "location",
  "duration",
  "cost",
  "difficulty",
  "openingHours",
  "booking",
  "driveTime",
  "track",
  "dates",
]);
export type FieldKey = z.infer<typeof FieldKeySchema>;

/* ------------------------------------------------------------------ */
/* Location / venue                                                     */
/* ------------------------------------------------------------------ */

export const WeatherZoneIdSchema = z.enum([
  "christchurch",
  "port-hills",
  "banks-peninsula",
  "selwyn-plains",
  "craigieburn",
  "arthurs-pass",
  "north-canterbury",
  "hanmer",
  "kaikoura",
  "mid-canterbury-alps",
  "mackenzie",
  "west-coast",
  "elsewhere",
]);
export type WeatherZoneId = z.infer<typeof WeatherZoneIdSchema>;

export const LocationSchema = LatLonSchema.extend({
  name: z.string(),
  region: z.string(),
  /** Coordinates are approximate (e.g. area centroid / car park), not a precise point. */
  approximate: z.boolean().default(true),
  weatherZone: WeatherZoneIdSchema.default("christchurch"),
});
export type Location = z.infer<typeof LocationSchema>;

export const VenueSchema = z.object({
  id: z.string(),
  name: z.string(),
  location: LocationSchema,
  url: z.string().url().optional(),
});
export type Venue = z.infer<typeof VenueSchema>;

/* ------------------------------------------------------------------ */
/* Hours                                                                */
/* ------------------------------------------------------------------ */

/** Opening hours as local (Pacific/Auckland) HH:mm intervals per weekday. Missing day = closed. */
export const OpeningHoursSchema = z.object({
  weekly: z.partialRecord(WeekdaySchema, z.array(z.tuple([z.string(), z.string()]))),
  note: z.string().optional(),
});
export type OpeningHours = z.infer<typeof OpeningHoursSchema>;

/* ------------------------------------------------------------------ */
/* Outdoor track                                                        */
/* ------------------------------------------------------------------ */

export const OutdoorTrackSchema = z.object({
  distanceKm: z.number().nonnegative().nullable(),
  elevationGainM: z.number().nonnegative().nullable(),
  trackType: z.enum(["loop", "return", "one-way", "network", "unknown"]),
  grade: z
    .enum(["easy-access", "short-walk", "walking-track", "great-walk", "tramping-track", "route", "unknown"])
    .default("unknown"),
  start: z.string().nullable(),
  finish: z.string().nullable(),
  parking: z.string().nullable(),
  multiDay: z.boolean().default(false),
  equipment: z.array(z.string()).default([]),
  hazards: z.array(z.string()).default([]),
  seasonalNotes: z.string().nullable().default(null),
  /** Optional GPX polyline [lat, lon][] imported by the user. */
  route: z.array(z.tuple([z.number(), z.number()])).optional(),
});
export type OutdoorTrack = z.infer<typeof OutdoorTrackSchema>;

/* ------------------------------------------------------------------ */
/* Events                                                               */
/* ------------------------------------------------------------------ */

export const RecurrenceSchema = z.object({
  freq: z.enum(["weekly", "fortnightly", "monthly-nth-weekday"]),
  weekdays: z.array(WeekdaySchema).min(1),
  /** For monthly-nth-weekday: 1..4 or -1 (last). */
  nth: z.number().int().min(-1).max(4).optional(),
  startTime: z.string(), // HH:mm local
  endTime: z.string(), // HH:mm local
  /** Inclusive local date range in which the recurrence is believed to run. */
  from: z.string().optional(),
  until: z.string().optional(),
  description: z.string(),
});
export type Recurrence = z.infer<typeof RecurrenceSchema>;

export const EventStatusSchema = z.enum(["scheduled", "cancelled", "postponed", "sold-out", "unconfirmed"]);
export type EventStatus = z.infer<typeof EventStatusSchema>;

export const EventDetailsSchema = z.object({
  /** ISO instant (UTC) for date-specific events. */
  start: z.string().optional(),
  end: z.string().optional(),
  recurrence: RecurrenceSchema.optional(),
  status: EventStatusSchema.default("scheduled"),
  venue: z.string().nullable().default(null),
  priceText: z.string().nullable().default(null),
  ticketUrl: z.string().url().optional(),
  ageRestriction: z.string().nullable().default(null),
  availability: z.string().nullable().default(null),
  lastChecked: z.string().nullable().default(null),
  /** Identifiers from source systems, used for deduplication. */
  externalIds: z.array(z.string()).default([]),
});
export type EventDetails = z.infer<typeof EventDetailsSchema>;

/* ------------------------------------------------------------------ */
/* Activity                                                             */
/* ------------------------------------------------------------------ */

export const ActivityKindSchema = z.enum([
  "place", // permanent place / experience available most days
  "track", // walking track / hike / ride
  "trip", // day trip or weekend getaway
  "event", // date-specific event
  "recurring", // regular event (e.g. weekly market) — dates not individually confirmed
]);
export type ActivityKind = z.infer<typeof ActivityKindSchema>;

export const SocialFitSchema = z.object({
  solo: z.boolean(),
  friends: z.boolean(),
  couples: z.boolean(),
  groups: z.boolean(),
  meetNewPeople: z.boolean(),
  organised: z.boolean(),
});
export type SocialFit = z.infer<typeof SocialFitSchema>;

export const WeatherProfileSchema = z.object({
  /** How much the experience depends on weather. */
  sensitivity: z.enum(["none", "low", "medium", "high"]),
  windExposed: z.boolean().default(false),
  needsDaylight: z.boolean().default(false),
  /** True for alpine/remote terrain where forecasts are notably less reliable. */
  alpine: z.boolean().default(false),
  /** True for activities that are *better* in bad weather (cosy indoor, waterfalls after rain…). */
  rainyDayFriendly: z.boolean().default(false),
});
export type WeatherProfile = z.infer<typeof WeatherProfileSchema>;

export const ActivitySchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  summary: z.string(),
  description: z.string().default(""),
  kind: ActivityKindSchema,
  categories: z.array(CategoryIdSchema).min(1),
  tags: z.array(z.string()).default([]),
  location: LocationSchema,
  setting: z.enum(["indoor", "outdoor", "mixed"]),
  /** Typical time on-site, hours. null = unknown. */
  durationHours: RangeSchema.nullable(),
  /** Per person, NZD, excluding travel. null = unknown. */
  costNZD: RangeSchema.nullable(),
  costNotes: z.string().nullable().default(null),
  /** 1 (very easy) … 5 (very demanding). null = unknown. */
  difficulty: z.number().int().min(1).max(5).nullable(),
  social: SocialFitSchema,
  weather: WeatherProfileSchema,
  /** Best seasons. Empty = good all year. */
  seasons: z.array(SeasonSchema).default([]),
  openingHours: OpeningHoursSchema.nullable().default(null),
  booking: z.enum(["none", "recommended", "required", "unknown"]),
  /** Approx. one-way drive from central Christchurch, minutes (curated estimate). */
  driveMinutesFromChristchurch: z.number().nonnegative().nullable().default(null),
  /** Reachable by public transport from Christchurch central. */
  publicTransport: z.boolean().default(false),
  track: OutdoorTrackSchema.nullable().default(null),
  event: EventDetailsSchema.nullable().default(null),
  safetyNotes: z.array(z.string()).default([]),
  image: z
    .object({ url: z.string().url(), credit: z.string(), license: z.string() })
    .nullable()
    .default(null),
  sources: z.array(ActivitySourceSchema).default([]),
  /** Default confidence for this record's facts. */
  confidence: ConfidenceSchema,
  fieldConfidence: z.partialRecord(FieldKeySchema, ConfidenceSchema).default({}),
  lastVerified: z.string().nullable().default(null),
  origin: z.enum(["catalogue", "user", "import", "feed", "demo"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Activity = z.infer<typeof ActivitySchema>;
/** Input type with defaults optional — used for authoring the catalogue. */
export type ActivityInput = z.input<typeof ActivitySchema>;

/** An Event is an Activity whose kind is "event" or "recurring". */
export type Event = Activity & { kind: "event" | "recurring"; event: EventDetails };

/* ------------------------------------------------------------------ */
/* Weather                                                              */
/* ------------------------------------------------------------------ */

export const HourlyWeatherSchema = z.object({
  time: z.string(), // ISO instant
  temperatureC: z.number().nullable(),
  precipitationProbability: z.number().nullable(),
  precipitationMm: z.number().nullable(),
  windKmh: z.number().nullable(),
  gustKmh: z.number().nullable(),
  weatherCode: z.number().nullable(),
  isDay: z.boolean().nullable(),
});
export type HourlyWeather = z.infer<typeof HourlyWeatherSchema>;

export const DailyWeatherSchema = z.object({
  date: z.string(), // YYYY-MM-DD local
  sunrise: z.string().nullable(),
  sunset: z.string().nullable(),
  tempMaxC: z.number().nullable(),
  tempMinC: z.number().nullable(),
  precipitationProbabilityMax: z.number().nullable(),
  precipitationSumMm: z.number().nullable(),
  windMaxKmh: z.number().nullable(),
  gustMaxKmh: z.number().nullable(),
  weatherCode: z.number().nullable(),
});
export type DailyWeather = z.infer<typeof DailyWeatherSchema>;

export const WeatherSnapshotSchema = z.object({
  id: z.string(), // zone id or "lat,lon"
  label: z.string(),
  lat: z.number(),
  lon: z.number(),
  provider: z.string(),
  fetchedAt: z.string(),
  current: z
    .object({
      time: z.string(),
      temperatureC: z.number().nullable(),
      windKmh: z.number().nullable(),
      precipitationMm: z.number().nullable(),
      weatherCode: z.number().nullable(),
    })
    .nullable(),
  hourly: z.array(HourlyWeatherSchema),
  daily: z.array(DailyWeatherSchema),
  warnings: z.array(z.object({ title: z.string(), severity: z.string(), url: z.string().optional() })).default([]),
  isDemo: z.boolean().default(false),
});
export type WeatherSnapshot = z.infer<typeof WeatherSnapshotSchema>;

/* ------------------------------------------------------------------ */
/* Preferences                                                          */
/* ------------------------------------------------------------------ */

export const FactorIdSchema = z.enum([
  "interest",
  "weather",
  "time",
  "budget",
  "travel",
  "social",
  "energy",
  "novelty",
  "season",
]);
export type FactorId = z.infer<typeof FactorIdSchema>;

export const WeightsSchema = z.record(FactorIdSchema, z.number().min(0).max(100));
export type Weights = z.infer<typeof WeightsSchema>;

export const CompanySchema = z.enum(["solo", "friends", "partner", "group"]);
export type Company = z.infer<typeof CompanySchema>;

export const SearchDefaultsSchema = z.object({
  maxBudget: z.number().nonnegative(),
  strictBudget: z.boolean(),
  maxTravelMinutes: z.number().nonnegative(),
  energy: EnergySchema,
  company: CompanySchema,
  meetNewPeople: z.boolean(),
  transport: TransportSchema,
  setting: z.enum(["any", "indoor", "outdoor"]),
  novelty: z.enum(["any", "familiar", "new"]),
});
export type SearchDefaults = z.infer<typeof SearchDefaultsSchema>;

export const UserPreferencesSchema = z.object({
  id: z.literal("me"),
  displayName: z.string().default(""),
  home: LocationSchema,
  /** -2 (dislike) … +2 (love). Missing = neutral. */
  interests: z.partialRecord(CategoryIdSchema, z.number().min(-2).max(2)),
  curious: z.array(CategoryIdSchema).default([]),
  favouriteActivityIds: z.array(z.string()).default([]),
  dislikedActivityIds: z.array(z.string()).default([]),
  favouriteLocations: z.array(z.string()).default([]),
  fitness: z.number().int().min(1).max(5).default(3),
  weights: WeightsSchema,
  defaults: SearchDefaultsSchema,
  /** Learning from feedback can be disabled entirely. */
  learningEnabled: z.boolean().default(true),
  /** Manual overrides of learned category adjustments (-1..1). */
  learnedOverrides: z.partialRecord(CategoryIdSchema, z.number().min(-1).max(1)).default({}),
  diversity: z.number().min(0).max(1).default(0.5),
  theme: z.enum(["system", "light", "dark"]).default("system"),
  updatedAt: z.string(),
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

/* ------------------------------------------------------------------ */
/* Personal records                                                     */
/* ------------------------------------------------------------------ */

export const SavedActivitySchema = z.object({
  id: z.string(),
  activityId: z.string(),
  collection: z.string().default("Saved"),
  note: z.string().default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedActivity = z.infer<typeof SavedActivitySchema>;

export const BucketTypeSchema = z.enum([
  "activity",
  "place",
  "adventure",
  "skill",
  "event",
  "travel",
  "challenge",
  "social",
]);

export const BucketListItemSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().default(""),
  type: BucketTypeSchema,
  category: CategoryIdSchema.nullable().default(null),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  estimatedCostNZD: z.number().nonnegative().nullable().default(null),
  estimatedDurationHours: z.number().nonnegative().nullable().default(null),
  location: LocationSchema.nullable().default(null),
  preferredSeasons: z.array(SeasonSchema).default([]),
  idealWeather: z.enum(["any", "dry", "clear", "snow", "calm"]).default("any"),
  requirements: z.string().default(""),
  targetDate: z.string().nullable().default(null),
  notes: z.string().default(""),
  relatedActivityIds: z.array(z.string()).default([]),
  status: z.enum(["idea", "planned", "done"]).default("idea"),
  completedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BucketListItem = z.infer<typeof BucketListItemSchema>;
export type BucketListItemInput = z.input<typeof BucketListItemSchema>;

export const CompletedExperienceSchema = z.object({
  id: z.string(),
  activityId: z.string().nullable(),
  title: z.string().min(1),
  date: z.string(), // YYYY-MM-DD local
  categories: z.array(CategoryIdSchema).default([]),
  locationName: z.string().default(""),
  lat: z.number().nullable().default(null),
  lon: z.number().nullable().default(null),
  people: z.string().default(""),
  actualCostNZD: z.number().nonnegative().nullable().default(null),
  actualDurationHours: z.number().nonnegative().nullable().default(null),
  enjoyment: z.number().int().min(1).max(5).nullable().default(null),
  difficulty: z.number().int().min(1).max(5).nullable().default(null),
  socialRating: z.number().int().min(1).max(5).nullable().default(null),
  wouldRepeat: z.enum(["yes", "maybe", "no"]).nullable().default(null),
  outdoors: z.boolean().default(false),
  social: z.boolean().default(false),
  /** Photos are stored as small data URLs (resized client-side). */
  photos: z.array(z.string()).default([]),
  notes: z.string().default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CompletedExperience = z.infer<typeof CompletedExperienceSchema>;
export type CompletedExperienceInput = z.input<typeof CompletedExperienceSchema>;

export const ActivityFeedbackSchema = z.object({
  id: z.string(),
  activityId: z.string(),
  type: z.enum(["dismissed", "not-interested", "more-like-this", "shown"]),
  createdAt: z.string(),
});
export type ActivityFeedback = z.infer<typeof ActivityFeedbackSchema>;

export const PlannedActivitySchema = z.object({
  id: z.string(),
  activityId: z.string().nullable(),
  title: z.string(),
  /** ISO instants. */
  start: z.string(),
  end: z.string(),
  kind: z.enum(["activity", "meal", "rest", "travel", "custom"]),
  costNZD: z.number().nonnegative().nullable().default(null),
  notes: z.string().default(""),
  locked: z.boolean().default(false),
});
export type PlannedActivity = z.infer<typeof PlannedActivitySchema>;

export const PlanStyleSchema = z.enum([
  "balanced",
  "adventure",
  "social",
  "relaxing",
  "budget",
  "productive",
  "explore",
]);
export type PlanStyle = z.infer<typeof PlanStyleSchema>;

export const WeekendPlanSchema = z.object({
  id: z.string(),
  title: z.string(),
  startDate: z.string(), // YYYY-MM-DD
  endDate: z.string(),
  style: PlanStyleSchema,
  budgetNZD: z.number().nonnegative().nullable().default(null),
  items: z.array(PlannedActivitySchema),
  notes: z.string().default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type WeekendPlan = z.infer<typeof WeekendPlanSchema>;

export const IntegrationConnectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["events", "weather", "outdoors", "calendar", "sync"]),
  status: z.enum(["connected", "not-configured", "error", "demo", "manual"]),
  lastSyncAt: z.string().nullable().default(null),
  lastError: z.string().nullable().default(null),
  itemCount: z.number().int().nonnegative().default(0),
  url: z.string().optional(),
});
export type IntegrationConnection = z.infer<typeof IntegrationConnectionSchema>;

/* ------------------------------------------------------------------ */
/* Recommendation                                                       */
/* ------------------------------------------------------------------ */

export const RecommendationRequestSchema = z.object({
  date: z.string(), // YYYY-MM-DD local
  startTime: z.string(), // HH:mm local
  /** Optional last day for multi-day windows (weekend away). */
  endDate: z.string().optional(),
  endTime: z.string(), // HH:mm local (if no endDate and < start → next day)
  maxBudget: z.number().nonnegative(),
  strictBudget: z.boolean(),
  maxTravelMinutes: z.number().nonnegative(),
  energy: EnergySchema,
  difficulty: z.object({ min: z.number().int().min(1).max(5), max: z.number().int().min(1).max(5) }),
  setting: z.enum(["any", "indoor", "outdoor"]),
  company: CompanySchema,
  meetNewPeople: z.boolean(),
  categories: z.array(CategoryIdSchema),
  transport: TransportSchema,
  novelty: z.enum(["any", "familiar", "new"]),
  origin: LocationSchema,
});
export type RecommendationRequest = z.infer<typeof RecommendationRequestSchema>;

export interface FactorResult {
  id: FactorId;
  /** 0..1 */
  value: number;
  /** Whether the inputs were known. Unknown factors are scored conservatively. */
  known: boolean;
  weight: number;
}

export interface Reason {
  text: string;
  tone: "positive" | "neutral" | "caution";
}

export interface Recommendation {
  activity: Activity;
  /** 0..100 */
  score: number;
  factors: FactorResult[];
  bonuses: { label: string; points: number }[];
  reasons: Reason[];
  cautions: Reason[];
  travel: TravelEstimate;
  /** Local times (Pacific/Auckland) of the suggested slot, if computed. */
  slot: { start: string; end: string } | null;
  totalCostEstimate: Range | null;
  occurrenceStart?: string;
}

export interface TravelEstimate {
  minutes: number;
  km: number;
  method: "curated" | "heuristic";
  mode: Transport;
  approximate: true;
}

export interface Exclusion {
  activity: Activity;
  reasons: string[];
}
