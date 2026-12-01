/** JSON backup & restore. Validates everything; invalid rows are reported, not silently imported. */
import { z } from "zod";
import {
  ActivityFeedbackSchema,
  ActivitySchema,
  BucketListItemSchema,
  CompletedExperienceSchema,
  SavedActivitySchema,
  UserPreferencesSchema,
  WeekendPlanSchema,
} from "../domain/types";
import { getDb } from "./database";

export const BACKUP_VERSION = 1;

export const BackupSchema = z.object({
  app: z.literal("weekend"),
  version: z.number().int(),
  exportedAt: z.string(),
  preferences: z.unknown().optional(),
  activities: z.array(z.unknown()).default([]),
  saved: z.array(z.unknown()).default([]),
  bucket: z.array(z.unknown()).default([]),
  history: z.array(z.unknown()).default([]),
  feedback: z.array(z.unknown()).default([]),
  plans: z.array(z.unknown()).default([]),
});
export type Backup = z.infer<typeof BackupSchema>;

export async function exportBackup(): Promise<Backup> {
  const db = getDb();
  return {
    app: "weekend",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    preferences: await db.preferences.get("me"),
    activities: (await db.activities.toArray()).filter((a) => a.origin !== "demo"),
    saved: await db.saved.toArray(),
    bucket: await db.bucket.toArray(),
    history: await db.history.toArray(),
    feedback: await db.feedback.toArray(),
    plans: await db.plans.toArray(),
  };
}

export interface ImportReport {
  imported: Record<string, number>;
  rejected: { table: string; index: number; error: string }[];
}

export async function importBackup(raw: unknown, mode: "merge" | "replace" = "merge"): Promise<ImportReport> {
  const parsed = BackupSchema.safeParse(raw);
  if (!parsed.success) throw new Error("This file isn't a Weekend backup.");
  const b = parsed.data;
  if (b.version > BACKUP_VERSION) throw new Error(`Backup version ${b.version} is newer than this app supports.`);
  const report: ImportReport = { imported: {}, rejected: [] };
  const db = getDb();

  const tables = [
    ["activities", ActivitySchema, db.activities, b.activities],
    ["saved", SavedActivitySchema, db.saved, b.saved],
    ["bucket", BucketListItemSchema, db.bucket, b.bucket],
    ["history", CompletedExperienceSchema, db.history, b.history],
    ["feedback", ActivityFeedbackSchema, db.feedback, b.feedback],
    ["plans", WeekendPlanSchema, db.plans, b.plans],
  ] as const;

  await db.transaction("rw", [db.activities, db.saved, db.bucket, db.history, db.feedback, db.plans, db.preferences], async () => {
    for (const [name, schema, table, rows] of tables) {
      if (mode === "replace") await table.clear();
      const ok: unknown[] = [];
      rows.forEach((row, index) => {
        const r = (schema as z.ZodType).safeParse(row);
        if (r.success) ok.push(r.data);
        else report.rejected.push({ table: name, index, error: r.error.issues[0]?.message ?? "invalid" });
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (table as any).bulkPut(ok);
      report.imported[name] = ok.length;
    }
    if (b.preferences) {
      const p = UserPreferencesSchema.safeParse(b.preferences);
      if (p.success) {
        await db.preferences.put(p.data);
        report.imported.preferences = 1;
      } else report.rejected.push({ table: "preferences", index: 0, error: p.error.issues[0]?.message ?? "invalid" });
    }
  });
  return report;
}

export async function clearAllData(): Promise<void> {
  const db = getDb();
  await Promise.all(db.tables.map((t) => t.clear()));
}
