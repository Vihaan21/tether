import { violatesDietaryConstraint } from "../places/placeModel";
import type { TripPreference, StopCategory } from "../../types/tripTypes";
import type { PlaceCandidate } from "../places/placesProvider";
import { getQualityScore, getPreferenceFitScore } from "../../utils/scoring";
const DEFAULT_SEARCH_CATEGORIES = ["activity", "food", "outdoor", "shopping", "market"];

// Maps the fixed vocabulary of onboarding-question tags (src/components/
// trip/TripOnboardingModal.tsx's ACTIVITY_OPTIONS/FOOD_OPTIONS `value`s) to
// the provider category strings searched below. Keeping this table here
// (rather than only filtering client-side) means the group's "what do you
// want to do" / "what food are you into" answers actually narrow which
// *provider* categories get searched — not just which of an unfiltered
// result set gets a higher preferenceFit score — so a group that only
// picked "outdoors" and "local cuisine" doesn't get a shopping-heavy list.
const INTEREST_TAG_TO_SEARCH_CATEGORY: Record<string, string> = {
  sightseeing: "activity",
  outdoors: "outdoor",
  relaxation: "outdoor",
  shopping: "shopping",
  local_markets: "market",
  nightlife: "activity",
  local_cuisine: "food",
  street_food: "food",
  fine_dining: "food",
  cafes_desserts: "food",
};

export function deriveSearchCategories(confirmedPreferences: TripPreference[]): string[] {
  const tags = confirmedPreferences
    .filter((p) => p.status === "confirmed" && p.category === "interest")
    .map((p) => String(p.value).toLowerCase());
  const mapped = new Set<string>();
  for (const tag of tags) {
    const category = INTEREST_TAG_TO_SEARCH_CATEGORY[tag] ?? (["food", "activity", "outdoor", "shopping", "market", "scenic", "museum"].includes(tag) ? tag : undefined);
    if (category) mapped.add(category);
  }
  // No confirmed interest tags (onboarding skipped, or an older trip) —
  // fall back to the broad sweep rather than searching nothing.
  return mapped.size > 0 ? Array.from(mapped) : DEFAULT_SEARCH_CATEGORIES;
}

export function mapToStopCategory(categories: string[]): StopCategory {
  for (const category of categories) {
    if (["food", "meal", "restaurant", "cafe", "bakery"].includes(category) || category.endsWith("_restaurant")) return "meal";
    if (category === "transport") return "transport";
    if (["activity", "outdoor", "shopping", "market", "scenic", "museum"].includes(category)) return "activity";
  }
  return "activity";
}


export function rankSuggestionCandidates(input: {
  candidates: PlaceCandidate[]; existingPlaceIds: string[]; confirmedPreferences: TripPreference[];
  budgetPerPerson: number | null; limit: number;
}): Array<{ candidate: PlaceCandidate; score: number }> {
  const seen = new Set(input.existingPlaceIds);
  const hardConstraints = input.confirmedPreferences.filter((p) => p.category === "constraint" && p.status === "confirmed").map((p) => String(p.value));
  const scored: Array<{ candidate: PlaceCandidate; score: number }> = [];
  for (const candidate of input.candidates) {
    if (seen.has(candidate.placeId) || candidate.openAtRequestedTime === false) continue;
    seen.add(candidate.placeId);
    if (violatesDietaryConstraint(candidate.categories, candidate.name, hardConstraints)) continue;
    if (input.budgetPerPerson != null && (candidate.estimatedCostPerPerson ?? 0) > input.budgetPerPerson) continue;
    const preferenceFit = getPreferenceFitScore({ categories: candidate.categories, confirmedPreferences: input.confirmedPreferences, estimatedCostPerPerson: candidate.estimatedCostPerPerson, budgetPerPerson: input.budgetPerPerson });
    scored.push({ candidate, score: getQualityScore({ rating: candidate.rating, reviewCount: candidate.reviewCount, preferenceFit }) });
  }
  return scored.sort((a, b) => b.score - a.score || a.candidate.placeId.localeCompare(b.candidate.placeId)).slice(0, Math.max(0, input.limit));
}
