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
import type { PlaceCandidate } from "../places/placesProvider";
import type { TripPreference } from "../../types/tripTypes";

// Broad category sweep so the browse list covers more than one kind of
// stop — a single gap-fill-style unfiltered search would over-represent
// whatever the provider considers most "prominent" nearby. Used as a
// fallback when the group hasn't answered the trip-creation onboarding
// questions (or confirmed no "interest" preferences at all) — see
// deriveSearchCategories below for the personalized path.
const SEARCH_RADIUS_METERS = 3000;
export const MAX_ACTIVE_SUGGESTIONS = 24;
export { mapToStopCategory } from "./suggestionScoring";
import { deriveSearchCategories, rankSuggestionCandidates } from "./suggestionScoring";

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

  const stopsSnap = await db().collection(`trips/${input.tripId}/stops`).get();
  const toCreate = rankSuggestionCandidates({
    candidates: resultsByCategory.flat(),
    existingPlaceIds: [...existingIds, ...stopsSnap.docs.map((d) => String(d.data().placeId))],
    confirmedPreferences: input.confirmedPreferences,
    budgetPerPerson: input.budgetPerPerson,
    limit: remainingSlots,
  });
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
