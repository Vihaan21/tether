/** Ranking for the "places nearby" list. Shared with the browser demo, so no Firebase imports. */
import type { TripPreference, StopCategory } from "../../types/tripTypes";
import type { PlaceCandidate } from "../places/placesProvider";
import { getQualityScore, getPreferenceFitScore } from "../../utils/scoring";
import { categoriesForInterest, confirmedConstraints, isRuledOut } from "./placeFit";

const DEFAULT_SEARCH_CATEGORIES = ["activity", "food", "outdoor", "shopping", "market"];
const SEARCHABLE = [...DEFAULT_SEARCH_CATEGORIES, "museum", "scenic", "nightlife"];

/**
 * What to search for: everything the group asked for, topped up to three kinds
 * so one answer doesn't produce a list of nothing but museums.
 */
export function deriveSearchCategories(confirmedPreferences: TripPreference[]): string[] {
  const constraints = confirmedConstraints(confirmedPreferences);
  const allowed = (category: string) =>
    SEARCHABLE.includes(category) &&
    !(category === "nightlife" && constraints.includes("no_nightlife")) &&
    !constraints.some((c) => c.startsWith("avoid_") && categoriesForInterest(c.slice(6))[0] === category);
  const wanted = new Set(
    confirmedPreferences
      .filter((p) => p.status === "confirmed" && p.category === "interest")
      .map((p) => categoriesForInterest(p.value)[0])
      .filter(allowed),
  );
  const target = wanted.size === 0 ? DEFAULT_SEARCH_CATEGORIES.length : 3;
  for (const category of ["food", "activity", "outdoor", "shopping", "market"]) {
    if (wanted.size >= target) break;
    if (allowed(category)) wanted.add(category);
  }
  return [...wanted];
}

export function mapToStopCategory(categories: string[]): StopCategory {
  for (const category of categories) {
    if (["food", "meal", "restaurant", "cafe", "bakery"].includes(category) || category.endsWith("_restaurant")) return "meal";
    if (category === "transport") return "transport";
    if (["activity", "outdoor", "shopping", "market", "scenic", "museum", "nightlife"].includes(category)) return "activity";
  }
  return "activity";
}

/** Each repeat of a kind already on the list costs this much, so the list stays varied without burying a great place. */
const REPEAT_PENALTY = 6;

export function rankSuggestionCandidates(input: {
  candidates: PlaceCandidate[];
  existingPlaceIds: string[];
  confirmedPreferences: TripPreference[];
  budgetPerPerson: number | null;
  limit: number;
}): Array<{ candidate: PlaceCandidate; score: number }> {
  const { confirmedPreferences, budgetPerPerson } = input;
  const seen = new Set(input.existingPlaceIds);
  const pool: Array<{ candidate: PlaceCandidate; score: number }> = [];
  for (const candidate of input.candidates) {
    if (seen.has(candidate.placeId) || candidate.openAtRequestedTime === false) continue;
    seen.add(candidate.placeId);
    if (isRuledOut(candidate, confirmedPreferences)) continue;
    if (budgetPerPerson != null && (candidate.estimatedCostPerPerson ?? 0) > budgetPerPerson) continue;
    const preferenceFit = getPreferenceFitScore({ categories: candidate.categories, confirmedPreferences, estimatedCostPerPerson: candidate.estimatedCostPerPerson, budgetPerPerson });
    pool.push({ candidate, score: getQualityScore({ rating: candidate.rating, reviewCount: candidate.reviewCount, preferenceFit }) });
  }
  pool.sort((a, b) => b.score - a.score || a.candidate.placeId.localeCompare(b.candidate.placeId));

  // Take the best each time, marking down kinds already picked. The score it
  // was picked at is the one saved, so sorting by score keeps this order.
  const kinds = new Map<string, number>();
  const picked: typeof pool = [];
  while (pool.length > 0 && picked.length < input.limit) {
    const worth = (p: (typeof pool)[number]) => p.score - REPEAT_PENALTY * (kinds.get(p.candidate.categories[0]) ?? 0);
    const best = pool.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    picked.push({ candidate: best.candidate, score: Math.max(0, worth(best)) });
    pool.splice(pool.indexOf(best), 1);
    const kind = best.candidate.categories[0];
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  return picked;
}
