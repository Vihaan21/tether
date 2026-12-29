import { violatesDietaryConstraint } from "../places/placeModel";
import { getHour } from "../../utils/dateTime";
/**
 * Gap-fill candidate scoring — docs/SPEC.md Section 12.3 step 8.
 *
 * Note: the weighted formula here (quality / routeEfficiency /
 * reviewConfidence / groupPreferenceFit as four independent terms) is
 * distinct from the Section 15 "Tether Fit Score" (Q = 0.45R + 0.25V +
 * 0.15S + 0.15F, exposed as getQualityScore in utils/scoring.ts) — Section
 * 12.3 explicitly separates reviewConfidence and preferenceFit into their
 * own top-level weighted terms rather than pre-blending them into a single
 * "quality" term, so this file computes rating/route/volume/preferenceFit
 * independently instead of reusing getQualityScore wholesale.
 */
import type { TripPreference } from "../../types/tripTypes";
import type { PlaceCandidate } from "../places/placesProvider";
import type { PlacesProvider } from "../places/placesProvider";
import type { RoutingProvider } from "../routing/routingProvider";
import { getRouteEfficiencyScore, getPreferenceFitScore } from "../../utils/scoring";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function reviewVolumeConfidence(reviewCount: number | null | undefined): number {
  return clamp((Math.log10((reviewCount ?? 0) + 1) / Math.log10(5000)) * 100, 0, 100);
}

export type GapFillCandidateResult = {
  placeId: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  rating: number | null;
  reviewCount: number | null;
  costPerPerson: number | null;
  detourMinutes: number;
  score: number;
  reasons: string[];
  providerAttribution?: string | null;
  providerUrl?: string | null;
};

export type GapFillInput = {
  prev: { lat: number; lng: number; endTime: Date };
  next: { lat: number; lng: number; startTime: Date };
  spareMinutes: number;
  confirmedPreferences: TripPreference[];
  budgetPerPerson: number | null;
  excludePlaceIds?: string[];
  timeZone?: string;
};

export async function scoreGapFill(input: GapFillInput, deps: { places: PlacesProvider; routing: RoutingProvider }): Promise<GapFillCandidateResult[]> {
  const midpoint = {
    lat: (input.prev.lat + input.next.lat) / 2,
    lng: (input.prev.lng + input.next.lng) / 2,
  };

  const hardConstraints = input.confirmedPreferences
    .filter((p) => p.category === "constraint" && p.status === "confirmed")
    .map((p) => String(p.value));

  const interestCategories = input.confirmedPreferences
    .filter((p) => p.category === "interest" && p.status === "confirmed")
    .map((p) => String(p.value).toLowerCase());

  const candidates = await deps.places.searchCandidates({
    center: midpoint,
    categories: [], // don't hard-filter by category — score handles fit instead
    radiusMeters: 4000,
    requestedTime: input.prev.endTime,
    maxPriceLevel: null,
    hardConstraints,
  });

  const routingProvider = deps.routing;
  const directRoute = await routingProvider.getTravelTime({
    origin: input.prev,
    destination: input.next,
    mode: "walk",
    departureTime: input.prev.endTime,
  });

  const results: GapFillCandidateResult[] = [];

  for (const candidate of candidates) {
    if (input.excludePlaceIds?.includes(candidate.placeId) || candidate.openAtRequestedTime === false) continue;
    if (violatesDietaryConstraint(candidate.categories, candidate.name, hardConstraints)) continue;
    if (input.confirmedPreferences.some((p) => p.status === "confirmed" && p.category === "constraint" && p.value === "no_early_mornings") && getHour(input.prev.endTime, input.timeZone) < 9) continue;
    const toCandidate = await routingProvider.getTravelTime({
      origin: input.prev,
      destination: { lat: candidate.lat, lng: candidate.lng },
      mode: "walk",
      departureTime: input.prev.endTime,
    });
    const fromCandidate = await routingProvider.getTravelTime({
      origin: { lat: candidate.lat, lng: candidate.lng },
      destination: input.next,
      mode: "walk",
      departureTime: input.prev.endTime,
    });
    const detourMinutes = Math.max(
      0,
      toCandidate.durationMinutes + fromCandidate.durationMinutes - directRoute.durationMinutes,
    );

    // Filter: must fit within the spare time (Section 12.3 step 7).
    if (detourMinutes + candidateDurationMinutesEstimate() > input.spareMinutes) continue;
    if (input.budgetPerPerson != null && (candidate.estimatedCostPerPerson ?? 0) > input.budgetPerPerson) {
      continue;
    }

    const qualityTerm = candidate.rating != null ? clamp((candidate.rating / 5) * 100, 0, 100) : 50;
    const routeEfficiencyTerm = getRouteEfficiencyScore({
      detourMinutes,
      spareTimeMinutes: input.spareMinutes,
    });
    const reviewConfidenceTerm = reviewVolumeConfidence(candidate.reviewCount);
    const groupPreferenceFitTerm = getPreferenceFitScore({
      categories: candidate.categories,
      confirmedPreferences: input.confirmedPreferences,
      estimatedCostPerPerson: candidate.estimatedCostPerPerson,
      budgetPerPerson: input.budgetPerPerson,
      startTime: input.prev.endTime,
      timeZone: input.timeZone,
    });

    const score =
      0.45 * qualityTerm + 0.25 * routeEfficiencyTerm + 0.15 * reviewConfidenceTerm + 0.15 * groupPreferenceFitTerm;

    const reasons = buildFitReasons(candidate, detourMinutes, interestCategories);

    results.push({
      placeId: candidate.placeId,
      name: candidate.name,
      category: candidate.categories[0] ?? "activity",
      lat: candidate.lat,
      lng: candidate.lng,
      rating: candidate.rating ?? null,
      reviewCount: candidate.reviewCount ?? null,
      costPerPerson: candidate.estimatedCostPerPerson ?? null,
      detourMinutes: Math.round(detourMinutes),
      score: Math.round(clamp(score, 0, 100)),
      reasons,
      providerAttribution: candidate.providerAttribution ?? null,
      providerUrl: candidate.providerUrl ?? null,
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

// A gap-fill stop is assumed to occupy a modest fixed slot (matches the
// seed fixture's ~90 minute Chelsea Market slot pattern) for the purpose of
// checking it fits inside the spare window alongside its detour.
function candidateDurationMinutesEstimate(): number {
  return 45;
}

function buildFitReasons(candidate: PlaceCandidate, detourMinutes: number, interestCategories: string[]): string[] {
  const reasons: string[] = [];
  if (candidate.rating != null && candidate.reviewCount != null) {
    reasons.push(`${candidate.rating.toFixed(1)}/5 from ${candidate.reviewCount.toLocaleString()} reviews`);
  }
  reasons.push(`Only about a ${Math.round(detourMinutes)}-minute detour from your route`);
  const matchedInterest = interestCategories.find((i) => candidate.categories.includes(i));
  if (matchedInterest) {
    reasons.push(`Matches the group's ${matchedInterest} interest`);
  }
  return reasons;
}
