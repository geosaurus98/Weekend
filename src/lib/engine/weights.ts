import type { FactorId, Weights } from "../domain/types";

export const FACTOR_LABELS: Record<FactorId, string> = {
  interest: "Personal interest match",
  weather: "Weather suitability",
  time: "Available time",
  budget: "Budget suitability",
  travel: "Travel convenience",
  social: "Social suitability",
  energy: "Energy & physical suitability",
  novelty: "Novelty",
  season: "Seasonal suitability",
};

export const DEFAULT_WEIGHTS: Weights = {
  interest: 22,
  weather: 15,
  time: 12,
  budget: 10,
  travel: 10,
  social: 10,
  energy: 8,
  novelty: 8,
  season: 5,
};

export const FACTOR_IDS = Object.keys(DEFAULT_WEIGHTS) as FactorId[];

/** Normalise arbitrary non-negative weights so they sum to 100. All-zero falls back to defaults. */
export function normaliseWeights(w: Partial<Weights>): Weights {
  const merged = FACTOR_IDS.map((id) => [id, Math.max(0, w[id] ?? DEFAULT_WEIGHTS[id])] as const);
  const total = merged.reduce((a, [, v]) => a + v, 0);
  if (total <= 0) return { ...DEFAULT_WEIGHTS };
  return Object.fromEntries(merged.map(([id, v]) => [id, (v / total) * 100])) as Weights;
}
