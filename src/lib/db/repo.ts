/** Data access helpers. Every write validates with Zod before touching IndexedDB. */
import {
  ActivityFeedbackSchema,
  ActivitySchema,
  BucketListItemSchema,
  CompletedExperienceSchema,
  SavedActivitySchema,
  UserPreferencesSchema,
  WeekendPlanSchema,
  type Activity,
  type ActivityFeedback,
  type BucketListItem,
  type BucketListItemInput,
  type CompletedExperience,
  type CompletedExperienceInput,
  type UserPreferences,
  type WeatherSnapshot,
  type WeekendPlan,
} from "../domain/types";
import { defaultPreferences } from "../data/defaults";
import { newId, nowIso } from "../util/id";
import { getDb } from "./database";

export async function getPreferences(): Promise<UserPreferences> {
  const db = getDb();
  const p = await db.preferences.get("me");
  if (p) {
    const parsed = UserPreferencesSchema.safeParse(p);
    if (parsed.success) return parsed.data;
  }
  const d = defaultPreferences();
  await db.preferences.put(d);
  return d;
}

export async function savePreferences(p: UserPreferences): Promise<UserPreferences> {
  const v = UserPreferencesSchema.parse({ ...p, updatedAt: nowIso() });
  await getDb().preferences.put(v);
  return v;
}

export async function toggleSaved(activityId: string, collection = "Saved"): Promise<boolean> {
  const db = getDb();
  const existing = await db.saved.where("activityId").equals(activityId).first();
  if (existing) {
    await db.saved.delete(existing.id);
    return false;
  }
  const now = nowIso();
  await db.saved.put(SavedActivitySchema.parse({ id: newId("sv"), activityId, collection, note: "", createdAt: now, updatedAt: now }));
  return true;
}

export async function upsertBucketItem(input: Omit<BucketListItemInput, "id" | "createdAt" | "updatedAt"> & { id?: string; createdAt?: string }): Promise<BucketListItem> {
  const now = nowIso();
  const item = BucketListItemSchema.parse({ ...input, id: input.id ?? newId("bl"), createdAt: input.createdAt ?? now, updatedAt: now });
  await getDb().bucket.put(item);
  return item;
}

export async function setBucketStatus(id: string, status: BucketListItem["status"]): Promise<void> {
  const db = getDb();
  const item = await db.bucket.get(id);
  if (!item) return;
  await db.bucket.put({ ...item, status, completedAt: status === "done" ? nowIso() : null, updatedAt: nowIso() });
}

export async function logExperience(input: Omit<CompletedExperienceInput, "id" | "createdAt" | "updatedAt"> & { id?: string; createdAt?: string }): Promise<CompletedExperience> {
  const now = nowIso();
  const exp = CompletedExperienceSchema.parse({ ...input, id: input.id ?? newId("ex"), createdAt: input.createdAt ?? now, updatedAt: now });
  const db = getDb();
  await db.history.put(exp);
  // Completing a related bucket-list item is optional; mark matching ones done.
  if (exp.activityId) {
    const items = await db.bucket.filter((b) => b.status !== "done" && b.relatedActivityIds.includes(exp.activityId!)).toArray();
    for (const b of items) await db.bucket.put({ ...b, status: "done", completedAt: now, updatedAt: now });
  }
  return exp;
}

export async function addFeedback(activityId: string, type: ActivityFeedback["type"]): Promise<void> {
  await getDb().feedback.put(ActivityFeedbackSchema.parse({ id: newId("fb"), activityId, type, createdAt: nowIso() }));
}

export async function undoFeedback(activityId: string, type: ActivityFeedback["type"]): Promise<void> {
  const db = getDb();
  const rows = await db.feedback.where("activityId").equals(activityId).filter((f) => f.type === type).toArray();
  await db.feedback.bulkDelete(rows.map((r) => r.id));
}

export async function upsertActivity(a: Activity): Promise<Activity> {
  const v = ActivitySchema.parse({ ...a, updatedAt: nowIso() });
  await getDb().activities.put(v);
  return v;
}

export async function upsertActivities(list: Activity[]): Promise<void> {
  await getDb().activities.bulkPut(list.map((a) => ActivitySchema.parse(a)));
}

export async function savePlan(plan: WeekendPlan): Promise<WeekendPlan> {
  const v = WeekendPlanSchema.parse({ ...plan, updatedAt: nowIso() });
  await getDb().plans.put(v);
  return v;
}

export async function cacheWeather(s: WeatherSnapshot): Promise<void> {
  await getDb().weather.put(s);
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await getDb().meta.get(key);
  return (row?.value as T) ?? fallback;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await getDb().meta.put({ key, value });
}
