import type { BucketListItem, CategoryId, CompletedExperience, Season } from "../domain/types";
import { seasonOf } from "../time/nz";

export interface Analytics {
  total: number;
  newExperiences: number;
  outdoorHours: number;
  socialCount: number;
  totalSpend: number;
  places: number;
  avgEnjoyment: number | null;
  favouriteCategories: { category: CategoryId; count: number; avgEnjoyment: number | null }[];
  bySeason: Record<Season, number>;
  byMonth: { month: string; count: number }[];
  bucket: { total: number; done: number; planned: number };
}

export function computeAnalytics(history: CompletedExperience[], bucket: BucketListItem[]): Analytics {
  const seenActivity = new Set<string>();
  let newExperiences = 0;
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  for (const h of sorted) {
    const key = h.activityId ?? h.title.toLowerCase();
    if (!seenActivity.has(key)) {
      newExperiences++;
      seenActivity.add(key);
    }
  }
  const catStats = new Map<CategoryId, { count: number; sum: number; n: number }>();
  for (const h of history)
    for (const c of h.categories) {
      const s = catStats.get(c) ?? { count: 0, sum: 0, n: 0 };
      s.count++;
      if (h.enjoyment != null) {
        s.sum += h.enjoyment;
        s.n++;
      }
      catStats.set(c, s);
    }
  const rated = history.filter((h) => h.enjoyment != null);
  const bySeason: Record<Season, number> = { summer: 0, autumn: 0, winter: 0, spring: 0 };
  const byMonthMap = new Map<string, number>();
  for (const h of history) {
    bySeason[seasonOf(h.date)]++;
    const m = h.date.slice(0, 7);
    byMonthMap.set(m, (byMonthMap.get(m) ?? 0) + 1);
  }
  return {
    total: history.length,
    newExperiences,
    outdoorHours: history.filter((h) => h.outdoors).reduce((a, h) => a + (h.actualDurationHours ?? 0), 0),
    socialCount: history.filter((h) => h.social).length,
    totalSpend: history.reduce((a, h) => a + (h.actualCostNZD ?? 0), 0),
    places: new Set(history.map((h) => h.locationName.trim().toLowerCase()).filter(Boolean)).size,
    avgEnjoyment: rated.length ? rated.reduce((a, h) => a + h.enjoyment!, 0) / rated.length : null,
    favouriteCategories: [...catStats]
      .map(([category, s]) => ({ category, count: s.count, avgEnjoyment: s.n ? s.sum / s.n : null }))
      .sort((a, b) => b.count - a.count || (b.avgEnjoyment ?? 0) - (a.avgEnjoyment ?? 0))
      .slice(0, 8),
    bySeason,
    byMonth: [...byMonthMap].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([month, count]) => ({ month, count })),
    bucket: {
      total: bucket.length,
      done: bucket.filter((b) => b.status === "done").length,
      planned: bucket.filter((b) => b.status === "planned").length,
    },
  };
}
