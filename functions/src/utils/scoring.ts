/**
 * Deterministic scoring utilities — docs/SPEC.md Section 21.
 *
 * DUPLICATION NOTE: this is a server-side port of src/lib/scoring.ts. Cloud
 * Functions deploy only the functions/ package (no cross-package imports),
 * the same constraint documented for shared/tripTypes.ts vs
 * functions/src/types/tripTypes.ts. src/lib/scoring.ts is the source of
 * truth for the scoring *formulas*; if you change weights/behavior there,
 * port the same change here so client-side optimistic previews and
 * server-side authoritative scores never disagree.
 */
import type { TripPreference } from "../types/tripTypes";
import { getHour } from "./dateTime";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// ---------------------------------------------------------------------------
// 21.1 Quality score
// ---------------------------------------------------------------------------

export function getQualityScore(input: {
  rating?: number | null;
  reviewCount?: number | null;
  preferenceFit: number; // 0-100
  sentimentSignal?: number | null; // 0-100, neutral default 50
}): number {
  const ratingScore = input.rating != null ? clamp((input.rating / 5) * 100, 0, 100) : 50;

  // Logarithmic review-volume confidence, capped so large chains don't dominate.
  const reviewCount = input.reviewCount ?? 0;
  const volumeConfidence = clamp((Math.log10(reviewCount + 1) / Math.log10(5000)) * 100, 0, 100);

  const sentiment = input.sentimentSignal ?? 50;
  const preferenceFit = clamp(input.preferenceFit, 0, 100);

  // R=0.45, V=0.25 (capped review confidence blended in), S=0.15, F=0.15
  // matches the Tether Fit Score weighting in Section 15.
  const score =
    0.45 * ratingScore + 0.25 * volumeConfidence + 0.15 * sentiment + 0.15 * preferenceFit;

  return Math.round(clamp(score, 0, 100));
}

// ---------------------------------------------------------------------------
// 21.2 Route efficiency score
// ---------------------------------------------------------------------------

export function getRouteEfficiencyScore(input: {
  detourMinutes: number;
  spareTimeMinutes: number;
}): number {
  if (input.spareTimeMinutes <= 0) return 0;
  const consumedRatio = clamp(input.detourMinutes / input.spareTimeMinutes, 0, 1);
  // Strongly penalize detours that consume most of the free time.
  const score = 100 * (1 - consumedRatio) ** 2;
  return Math.round(clamp(score, 0, 100));
}

// ---------------------------------------------------------------------------
// 21.3 Preference fit score
// ---------------------------------------------------------------------------

export function getPreferenceFitScore(input: {
  categories: string[];
  confirmedPreferences: TripPreference[];
  estimatedCostPerPerson?: number | null;
  budgetPerPerson?: number | null;
  startTime?: Date;
  timeZone?: string;
}): number {
  let score = 50; // neutral baseline

  const confirmed = input.confirmedPreferences.filter((p) => p.status === "confirmed");

  for (const pref of confirmed) {
    const label = String(pref.value).toLowerCase();
    const matchesCategory = input.categories.some((c) => c.toLowerCase().includes(label));

    if (pref.category === "interest" && matchesCategory) {
      score += 15 * pref.strength;
    }
    if (pref.category === "constraint") {
      if (label === "no_early_mornings" && input.startTime && getHour(input.startTime, input.timeZone) < 9) {
        score -= 30 * pref.strength;
      }
    }
  }

  if (input.budgetPerPerson != null && input.estimatedCostPerPerson != null) {
    const ratio = input.estimatedCostPerPerson / input.budgetPerPerson;
    if (ratio > 1) {
      score -= clamp((ratio - 1) * 100, 0, 40);
    }
  }

  return Math.round(clamp(score, 0, 100));
}

// ---------------------------------------------------------------------------
// 21.4 Feasibility score
// ---------------------------------------------------------------------------

export function getFeasibilityScore(
  conflicts: Array<{ severity: "info" | "warning" | "blocking"; resolved: boolean }>,
): number {
  let score = 100;
  for (const conflict of conflicts) {
    if (conflict.resolved) continue;
    if (conflict.severity === "info") score -= 3;
    if (conflict.severity === "warning") score -= 12;
    if (conflict.severity === "blocking") score -= 30;
  }
  return Math.round(clamp(score, 0, 100));
}
