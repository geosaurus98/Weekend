/**
 * Local-first persistence (IndexedDB via Dexie). All personal data stays on this device
 * unless you export it. Catalogue records live in code; only user/imported/feed
 * activities are stored here.
 */
import Dexie, { type Table } from "dexie";
import type {
  Activity,
  ActivityFeedback,
  BucketListItem,
  CompletedExperience,
  IntegrationConnection,
  SavedActivity,
  UserPreferences,
  WeatherSnapshot,
  WeekendPlan,
} from "../domain/types";

export interface MetaRow {
  key: string;
  value: unknown;
}

export class WeekendDB extends Dexie {
  activities!: Table<Activity, string>;
  saved!: Table<SavedActivity, string>;
  bucket!: Table<BucketListItem, string>;
  history!: Table<CompletedExperience, string>;
  feedback!: Table<ActivityFeedback, string>;
  plans!: Table<WeekendPlan, string>;
  preferences!: Table<UserPreferences, string>;
  weather!: Table<WeatherSnapshot, string>;
  integrations!: Table<IntegrationConnection, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = "weekend") {
    super(name);
    this.version(1).stores({
      activities: "id, kind, origin, updatedAt",
      saved: "id, activityId, collection, createdAt",
      bucket: "id, status, priority, type, createdAt",
      history: "id, activityId, date, createdAt",
      feedback: "id, activityId, type, createdAt",
      plans: "id, startDate, updatedAt",
      preferences: "id",
      weather: "id, fetchedAt",
      integrations: "id",
      meta: "key",
    });
  }
}

let instance: WeekendDB | null = null;
export function getDb(): WeekendDB {
  if (!instance) instance = new WeekendDB();
  return instance;
}

/** Test helper: use a fresh, isolated database. */
export function setDbForTests(db: WeekendDB): void {
  instance = db;
}
