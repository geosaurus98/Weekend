/**
 * "Surprise me": weighted-random pick among feasible recommendations.
 * Hard constraints are always respected (we only sample from `recommend` results).
 * Occasionally (stretch) we deliberately sample from outside your usual interests.
 */
import type { Activity, Recommendation, RecommendationRequest } from "../domain/types";
import { mulberry32 } from "../util/random";
import { weightedPick } from "../util/random";
import type { EngineContext } from "./context";
import { recommend } from "./recommend";

export interface SurpriseOptions {
  seed: number;
  /** 0..1 probability of picking a "stretch" activity outside usual preferences. */
  stretch?: number;
  exclude?: string[];
}

export interface SurprisePick {
  pick: Recommendation | null;
  stretch: boolean;
  poolSize: number;
}

export function surprise(
  activities: Activity[],
  req: RecommendationRequest,
  ctx: EngineContext,
  opts: SurpriseOptions,
): SurprisePick {
  const rand = mulberry32(opts.seed);
  const { results } = recommend(activities, req, ctx, { raw: true });
  const pool = results.filter((r) => !(opts.exclude ?? []).includes(r.activity.id));
  if (!pool.length) return { pick: null, stretch: false, poolSize: 0 };

  const interest = (r: Recommendation) => r.factors.find((f) => f.id === "interest")?.value ?? 0.5;
  const stretchPool = pool.filter((r) => interest(r) <= 0.65 && r.score >= 40);
  const useStretch = stretchPool.length > 0 && rand() < (opts.stretch ?? 0.2);
  const from = useStretch ? stretchPool : pool;
  // Square the score so better matches are favoured but anything feasible can come up.
  const pick = weightedPick(from, (r) => Math.max(1, r.score) ** 2, rand) ?? null;
  return { pick, stretch: useStretch, poolSize: pool.length };
}
