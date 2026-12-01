import { beforeEach, describe, expect, it } from "vitest";
import { WeekendDB, setDbForTests, getDb } from "@/lib/db/database";
import { getPreferences, logExperience, savePreferences, toggleSaved, upsertBucketItem, addFeedback, undoFeedback } from "@/lib/db/repo";
import { clearAllData, exportBackup, importBackup } from "@/lib/db/backup";
import { computeAnalytics } from "@/lib/engine/analytics";
import { bucketAlignment } from "@/lib/engine/bucket-match";
import { CATALOGUE_BY_ID } from "@/lib/data/catalogue";
import { CHRISTCHURCH } from "@/lib/geo/distance";

let n = 0;
beforeEach(() => {
  setDbForTests(new WeekendDB(`test-${n++}`));
});

describe("persistence", () => {
  it("creates default preferences once and saves edits", async () => {
    const p = await getPreferences();
    expect(p.home.name).toMatch(/Christchurch/);
    await savePreferences({ ...p, fitness: 5 });
    expect((await getPreferences()).fitness).toBe(5);
  });
  it("toggles saved activities", async () => {
    expect(await toggleSaved("rapaki-track")).toBe(true);
    expect(await getDb().saved.count()).toBe(1);
    expect(await toggleSaved("rapaki-track")).toBe(false);
    expect(await getDb().saved.count()).toBe(0);
  });
  it("records feedback and can undo it", async () => {
    await addFeedback("rapaki-track", "dismissed");
    expect(await getDb().feedback.count()).toBe(1);
    await undoFeedback("rapaki-track", "dismissed");
    expect(await getDb().feedback.count()).toBe(0);
  });
  it("logging an experience completes related bucket-list items", async () => {
    const b = await upsertBucketItem({ name: "Devils Punchbowl", type: "place", relatedActivityIds: ["devils-punchbowl"] });
    expect(b.status).toBe("idea");
    await logExperience({ activityId: "devils-punchbowl", title: "Punchbowl", date: "2026-12-05", enjoyment: 5 });
    expect((await getDb().bucket.get(b.id))!.status).toBe("done");
  });
  it("rejects invalid experience data", async () => {
    await expect(logExperience({ activityId: null, title: "", date: "2026-12-05" })).rejects.toThrow();
  });
});

describe("backup & restore", () => {
  it("round-trips all personal data", async () => {
    await getPreferences();
    await toggleSaved("rapaki-track");
    await upsertBucketItem({ name: "Climb Avalanche Peak", type: "challenge" });
    await logExperience({ activityId: null, title: "Board games", date: "2026-11-20", enjoyment: 4, categories: ["games"] });
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    await clearAllData();
    expect(await getDb().history.count()).toBe(0);
    const report = await importBackup(backup, "replace");
    expect(report.rejected).toEqual([]);
    expect(await getDb().history.count()).toBe(1);
    expect(await getDb().bucket.count()).toBe(1);
    expect(await getDb().saved.count()).toBe(1);
  });
  it("reports invalid rows instead of importing them", async () => {
    const report = await importBackup({ app: "weekend", version: 1, exportedAt: "x", history: [{ nope: true }], bucket: [] });
    expect(report.rejected.length).toBe(1);
    expect(await getDb().history.count()).toBe(0);
  });
  it("refuses non-Weekend files and newer versions", async () => {
    await expect(importBackup({ foo: 1 })).rejects.toThrow(/isn't a Weekend backup/);
    await expect(importBackup({ app: "weekend", version: 99, exportedAt: "x" })).rejects.toThrow(/newer/);
  });
});

describe("analytics & bucket alignment", () => {
  it("summarises experiences", () => {
    const mk = (title: string, date: string, extra = {}) => ({ id: title + date, activityId: null, title, date, categories: ["hiking" as const], locationName: title, lat: null, lon: null, people: "", actualCostNZD: 10, actualDurationHours: 2, enjoyment: 4, difficulty: null, socialRating: null, wouldRepeat: null, outdoors: true, social: false, photos: [], notes: "", createdAt: "", updatedAt: "", ...extra });
    const a = computeAnalytics([mk("A", "2026-01-10"), mk("A", "2026-02-10"), mk("B", "2026-07-01", { social: true, outdoors: false })], []);
    expect(a.total).toBe(3);
    expect(a.newExperiences).toBe(2);
    expect(a.outdoorHours).toBe(4);
    expect(a.socialCount).toBe(1);
    expect(a.totalSpend).toBe(30);
    expect(a.bySeason.summer).toBe(2);
    expect(a.favouriteCategories[0]!.category).toBe("hiking");
  });
  it("aligns bucket items with season, budget and distance", () => {
    const item = { id: "b", name: "Tekapo stars", description: "", type: "travel" as const, category: null, priority: "high" as const, estimatedCostNZD: 300, estimatedDurationHours: 24, location: null, preferredSeasons: ["winter" as const], idealWeather: "any" as const, requirements: "", targetDate: null, notes: "", relatedActivityIds: ["tekapo-dark-sky"], status: "idea" as const, completedAt: null, createdAt: "", updatedAt: "" };
    const summer = bucketAlignment(item, { date: "2026-12-05", budget: 500, origin: CHRISTCHURCH, maxTravelMinutes: 240, activitiesById: CATALOGUE_BY_ID });
    expect(summer.aligned).toBe(false);
    const winter = bucketAlignment(item, { date: "2026-07-04", budget: 500, origin: CHRISTCHURCH, maxTravelMinutes: 240, activitiesById: CATALOGUE_BY_ID });
    expect(winter.aligned).toBe(true);
  });
});
