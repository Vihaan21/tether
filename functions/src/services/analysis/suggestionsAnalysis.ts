/**
 * Nearby-suggestions population — the "once the location is set, things to
 * do should start popping up" pipeline. Distinct from gapFillAnalysis.ts:
 * that scores candidates to fill one specific gap between two existing
 * stops; this searches broadly around a center (the geocoded destination,
 * or a newly-added stop) and writes a standing, browsable list of
 * TripSuggestion docs a member can drag into any day (see
 * functions/src/triggers/tripSuggestions.ts).
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../../utils/firestoreHelpers";
import { getPlacesProvider } from "../places/providerFactory";
import { getQualityScore, getPreferenceFitScore } from "../../utils/scoring";
import type { PlaceCandidate } from "../places/placesProvider";
import type { StopCategory, TripPreference } from "../../types/tripTypes";

// Broad category sweep so the browse list covers more than one kind of
// stop — a single gap-fill-style unfiltered search would over-represent
// whatever the provider considers most "prominent" nearby. Used as a
// fallback when the group hasn't answered the trip-creation onboarding
// questions (or confirmed no "interest" preferences at all) — see
// deriveSearchCategories below for the personalized path.
const DEFAULT_SEARCH_CATEGORIES = ["activity", "food", "outdoor", "shopping", "market"];
const SEARCH_RADIUS_METERS = 3000;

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

function deriveSearchCategories(confirmedPreferences: TripPreference[]): string[] {
  const tags = confirmedPreferences
    .filter((p) => p.status === "confirmed" && p.category === "interest")
    .map((p) => String(p.value));
  const mapped = new Set<string>();
  for (const tag of tags) {
    const category = INTEREST_TAG_TO_SEARCH_CATEGORY[tag];
    if (category) mapped.add(category);
  }
  // No confirmed interest tags (onboarding skipped, or an older trip) —
  // fall back to the broad sweep rather than searching nothing.
  return mapped.size > 0 ? Array.from(mapped) : DEFAULT_SEARCH_CATEGORIES;
}

// Caps total *active* (undecided) suggestions per trip so the browse list
// stays a curated shortlist, not a wall of options (CLAUDE.md's "don't
// create choice overload" — applied here as a volume cap rather than the
// 1-3-1 pattern, since this is a browsable list a member opts into, not a
// forced decision).
export const MAX_ACTIVE_SUGGESTIONS = 24;

export function mapToStopCategory(categories: string[]): StopCategory {
  return categories.some((c) => ["food", "meal", "restaurant"].includes(c)) ? "meal" : "activity";
}

export async function populateSuggestionsNearCenter(input: {
  tripId: string;
  center: { lat: number; lng: number };
  sourceStopId: string | null;
  confirmedPreferences: TripPreference[];
  budgetPerPerson: number | null;
}): Promise<number> {
  const hardConstraints = input.confirmedPreferences
    .filter((p) => p.category === "constraint" && p.status === "confirmed")
    .map((p) => String(p.value));

  // Check the cap *before* spending any provider calls — a trip whose
  // suggestions list is already full (e.g. checkNeighborConflicts firing
  // again on a later stop) shouldn't burn Places/Geocoding quota only to
  // discard every result.
  const suggestionsRef = db().collection(`trips/${input.tripId}/suggestions`);
  const existingSnap = await suggestionsRef.get();
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const activeCount = existingSnap.docs.filter((d) => d.data().status === "active").length;
  const remainingSlots = Math.max(0, MAX_ACTIVE_SUGGESTIONS - activeCount);
  if (remainingSlots === 0) return 0;

  const provider = getPlacesProvider();
  const searchCategories = deriveSearchCategories(input.confirmedPreferences);
  const resultsByCategory = await Promise.all(
    searchCategories.map((category) =>
      provider
        .searchCandidates({
          center: input.center,
          categories: [category],
          radiusMeters: SEARCH_RADIUS_METERS,
          maxPriceLevel: null,
          hardConstraints,
        })
        .catch(() => [] as PlaceCandidate[]),
    ),
  );

  const seen = new Set<string>();
  const scored: Array<{ candidate: PlaceCandidate; score: number }> = [];
  for (const list of resultsByCategory) {
    for (const candidate of list) {
      if (seen.has(candidate.placeId) || existingIds.has(candidate.placeId)) continue;
      seen.add(candidate.placeId);
      const preferenceFit = getPreferenceFitScore({
        categories: candidate.categories,
        confirmedPreferences: input.confirmedPreferences,
        estimatedCostPerPerson: candidate.estimatedCostPerPerson,
        budgetPerPerson: input.budgetPerPerson,
      });
      const score = getQualityScore({
        rating: candidate.rating,
        reviewCount: candidate.reviewCount,
        preferenceFit,
      });
      scored.push({ candidate, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const toCreate = scored.slice(0, remainingSlots);
  if (toCreate.length === 0) return 0;

  const batch = db().batch();
  for (const { candidate, score } of toCreate) {
    const ref = suggestionsRef.doc(candidate.placeId);
    batch.set(ref, {
      placeId: candidate.placeId,
      name: candidate.name,
      category: candidate.categories[0] ?? "activity",
      lat: candidate.lat,
      lng: candidate.lng,
      rating: candidate.rating ?? null,
      reviewCount: candidate.reviewCount ?? null,
      estimatedCostPerPerson: candidate.estimatedCostPerPerson ?? null,
      priceLevel: candidate.priceLevel ?? null,
      score,
      providerAttribution: candidate.providerAttribution ?? null,
      providerUrl: candidate.providerUrl ?? null,
      sourceStopId: input.sourceStopId,
      status: "active",
      requestedDay: null,
      requestedByUid: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
  return toCreate.length;
}
