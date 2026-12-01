import type {
  ActivityFeedback,
  BucketListItem,
  CompletedExperience,
  SavedActivity,
  UserPreferences,
  WeatherSnapshot,
  WeatherZoneId,
} from "../domain/types";

/** Everything the engine needs besides the activities and the request. Pure data — no I/O. */
export interface EngineContext {
  now: number;
  preferences: UserPreferences;
  history: CompletedExperience[];
  feedback: ActivityFeedback[];
  saved: SavedActivity[];
  bucket: BucketListItem[];
  /** Forecast per weather zone (destination weather). */
  weather: Partial<Record<WeatherZoneId, WeatherSnapshot>>;
  /** Activity ids recently shown to the user (for rotation). */
  recentlyShown?: string[];
  /** Seed for controlled randomness; same seed → same ordering. */
  seed?: number;
}
