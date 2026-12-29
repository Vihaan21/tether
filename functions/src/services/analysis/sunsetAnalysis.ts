/**
 * Sunset-before-dinner candidate scoring — docs/SPEC.md Section 12.7 / 27.1
 * (Phase 5 stretch feature #1: "suggestSunsetSpot").
 *
 * Deliberately narrower than gapFillAnalysis.ts's general-purpose gap-fill
 * scoring: this only searches for `categories: ["scenic"]` candidates (see
 * mockPlacesProvider.ts), and assumes a short, fixed-length stop (15-30 min
 * per Section 27.1 — "Recommend a 15-30 minute stop"), not an open-ended
 * activity slot. The detour-scoring approach (to-candidate + from-candidate
 * minus direct route) mirrors gapFillAnalysis.ts intentionally, since it's
 * the same underlying question ("how much extra time does visiting this
 * place cost relative to going straight to the next stop").
 */
import { getPlacesProvider } from "../places/providerFactory";
import { getRoutingProvider } from "../routing/providerFactory";
import { getRouteEfficiencyScore } from "../../utils/scoring";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// Section 27.1: "Recommend a 15-30 minute stop" — pick the midpoint as the
// fixed assumed duration for fit-checking and for the eventual stop slot
// (see generateGapFillRecommendation.ts's onRecommendationAccepted, which
// branches on recommendation.type === "sunset" to use this exact value).
export const SUNSET_STOP_MINUTES = 20;

export type SunsetCandidateResult = {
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

export async function scoreSunsetCandidates(input: {
  prev: { lat: number; lng: number; endTime: Date };
  dinner: { lat: number; lng: number; startTime: Date };
  spareMinutes: number;
  excludePlaceIds?: string[];
}): Promise<SunsetCandidateResult[]> {
  const candidates = await getPlacesProvider().searchCandidates({
    center: { lat: input.dinner.lat, lng: input.dinner.lng },
    categories: ["scenic"],
    radiusMeters: 3000,
    requestedTime: input.prev.endTime,
    maxPriceLevel: null,
    hardConstraints: [],
  });

  if (candidates.length === 0) return [];

  const routingProvider = getRoutingProvider();
  const directRoute = await routingProvider.getTravelTime({
    origin: input.prev,
    destination: input.dinner,
    mode: "walk",
    departureTime: input.prev.endTime,
  });

  const results: SunsetCandidateResult[] = [];

  for (const candidate of candidates) {
    if (input.excludePlaceIds?.includes(candidate.placeId) || candidate.openAtRequestedTime === false) continue;
    const toCandidate = await routingProvider.getTravelTime({
      origin: input.prev,
      destination: { lat: candidate.lat, lng: candidate.lng },
      mode: "walk",
      departureTime: input.prev.endTime,
    });
    const fromCandidate = await routingProvider.getTravelTime({
      origin: { lat: candidate.lat, lng: candidate.lng },
      destination: input.dinner,
      mode: "walk",
      departureTime: input.prev.endTime,
    });
    const detourMinutes = Math.max(
      0,
      toCandidate.durationMinutes + fromCandidate.durationMinutes - directRoute.durationMinutes,
    );

    // Section 12.7 step 3: "if it fits timing and route constraints" — the
    // stop itself plus its detour must fit inside the real spare gap.
    if (detourMinutes + SUNSET_STOP_MINUTES > input.spareMinutes) continue;

    const qualityTerm = candidate.rating != null ? clamp((candidate.rating / 5) * 100, 0, 100) : 50;
    const routeEfficiencyTerm = getRouteEfficiencyScore({
      detourMinutes,
      spareTimeMinutes: input.spareMinutes,
    });
    const score = 0.55 * qualityTerm + 0.45 * routeEfficiencyTerm;

    const reasons: string[] = [];
    if (candidate.rating != null && candidate.reviewCount != null) {
      reasons.push(`${candidate.rating.toFixed(1)}/5 from ${candidate.reviewCount.toLocaleString()} reviews`);
    }
    reasons.push(`About a ${Math.round(detourMinutes)}-minute detour on the way to dinner`);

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
