/**
 * Transparent preference learning.
 *
 * Learned adjustments are small (−1…+1 per category, applied at ±20% of the
 * interest factor), derived only from explicit signals: completed-experience
 * ratings, saves, "more like this" and "not interested". Never from the mere
 * absence of activity — not doing something is not evidence of dislike.
 */
import type { Activity, CategoryId } from "../domain/types";
import type { EngineContext } from "./context";

export interface LearnedSignal {
  category: CategoryId;
  adjustment: number; // -1..1
  evidence: string[];
}

export function learnCategoryAffinities(
  ctx: Pick<EngineContext, "history" | "feedback" | "saved" | "preferences">,
  activitiesById: Map<string, Activity>,
): Map<CategoryId, LearnedSignal> {
  const acc = new Map<CategoryId, { sum: number; n: number; evidence: string[] }>();
  const add = (cats: CategoryId[], v: number, why: string) => {
    for (const c of cats) {
      const e = acc.get(c) ?? { sum: 0, n: 0, evidence: [] };
      e.sum += v;
      e.n += 1;
      if (e.evidence.length < 4) e.evidence.push(why);
      acc.set(c, e);
    }
  };

  if (ctx.preferences.learningEnabled) {
    for (const h of ctx.history) {
      const cats = h.categories.length ? h.categories : (h.activityId ? activitiesById.get(h.activityId)?.categories : []) ?? [];
      if (h.enjoyment != null) {
        // 1→-1, 3→0, 5→+1
        add(cats, (h.enjoyment - 3) / 2, `Rated "${h.title}" ${h.enjoyment}/5`);
      }
      if (h.wouldRepeat === "yes") add(cats, 0.4, `Would do "${h.title}" again`);
      if (h.wouldRepeat === "no") add(cats, -0.4, `Wouldn't repeat "${h.title}"`);
    }
    for (const s of ctx.saved) {
      const a = activitiesById.get(s.activityId);
      if (a) add(a.categories, 0.25, `Saved "${a.name}"`);
    }
    for (const f of ctx.feedback) {
      const a = activitiesById.get(f.activityId);
      if (!a) continue;
      if (f.type === "more-like-this") add(a.categories, 0.5, `Wanted more like "${a.name}"`);
      if (f.type === "not-interested") add(a.categories, -0.3, `Not interested in "${a.name}"`);
      // "dismissed" and "shown" are deliberately NOT treated as dislike.
    }
  }

  const out = new Map<CategoryId, LearnedSignal>();
  for (const [category, e] of acc) {
    // Shrink towards zero with few observations.
    const adjustment = Math.max(-1, Math.min(1, e.sum / (e.n + 1)));
    out.set(category, { category, adjustment, evidence: e.evidence });
  }
  for (const [cat, v] of Object.entries(ctx.preferences.learnedOverrides) as [CategoryId, number][]) {
    out.set(cat, { category: cat, adjustment: v, evidence: ["Manually adjusted"] });
  }
  return out;
}
