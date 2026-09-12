/**
 * Deterministic mock places provider for the NYC Weekend demo —
 * docs/SPEC.md Section 13.2. Small static candidate set (policy-compliant
 * mock metadata only, no scraping) reused/extended from the seed fixture's
 * Chelsea Market entry (functions/src/seed/fixtures.ts).
 */
import type { PlaceCandidate, PlaceSearchRequest, PlacesProvider } from "./placesProvider";

const CANDIDATES: PlaceCandidate[] = [
  {
    placeId: "place-chelsea-market",
    name: "Chelsea Market",
    categories: ["food", "shopping", "market"],
    // Kept within ~450m of the seeded ferry stop (40.7038, -73.9909) so a
    // live gap-fill run stays consistent with the seeded "6-minute walk"
    // stop fixture — see functions/src/seed/fixtures.ts.
    lat: 40.7073,
    lng: -73.9908,
    rating: 4.6,
    reviewCount: 18700,
    priceLevel: 2,
    estimatedCostPerPerson: 18,
    openAtRequestedTime: true,
    providerAttribution: "Mock Places Data",
    providerUrl: null,
    imageUrl: null,
  },
  {
    placeId: "place-brooklyn-flea",
    name: "Brooklyn Flea",
    categories: ["shopping", "market"],
    lat: 40.7024,
    lng: -73.9877,
    rating: 4.4,
    reviewCount: 3200,
    priceLevel: 2,
    estimatedCostPerPerson: 15,
    openAtRequestedTime: true,
    providerAttribution: "Mock Places Data",
    providerUrl: null,
    imageUrl: null,
  },
  {
    placeId: "place-books-are-magic",
    name: "Books Are Magic",
    categories: ["shopping", "activity"],
    lat: 40.6873,
    lng: -73.9977,
    rating: 4.8,
    reviewCount: 850,
    priceLevel: 2,
    estimatedCostPerPerson: 10,
    openAtRequestedTime: true,
    providerAttribution: "Mock Places Data",
    providerUrl: null,
    imageUrl: null,
  },
  {
    placeId: "place-halal-guys",
    name: "The Halal Guys",
    categories: ["food"],
    lat: 40.7644,
    lng: -73.9793,
    rating: 4.3,
    reviewCount: 24500,
    priceLevel: 1,
    estimatedCostPerPerson: 12,
    openAtRequestedTime: true,
    providerAttribution: "Mock Places Data",
    providerUrl: null,
    imageUrl: null,
  },
  {
    placeId: "place-domino-park",
    name: "Domino Park",
    // "scenic" is appended (not prepended) so it doesn't change this
    // candidate's default display category (categories[0]) for the
    // general gap-fill path — see gapFillAnalysis.ts. It's only used as a
    // filter tag by the sunset-suggestion feature (sunsetAnalysis.ts),
    // which searches specifically for `categories: ["scenic"]`. A
    // waterfront East River park is a genuinely good sunset-viewing spot.
    categories: ["activity", "outdoor", "scenic"],
    lat: 40.7178,
    lng: -73.9668,
    rating: 4.7,
    reviewCount: 6400,
    priceLevel: 0,
    estimatedCostPerPerson: 0,
    openAtRequestedTime: true,
    providerAttribution: "Mock Places Data",
    providerUrl: null,
    imageUrl: null,
  },
];

function haversineMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

export class MockPlacesProvider implements PlacesProvider {
  async searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]> {
    const constraints = request.hardConstraints.map((c) => c.toLowerCase());

    return CANDIDATES.filter((c) => {
      const distance = haversineMeters(request.center, { lat: c.lat, lng: c.lng });
      if (distance > request.radiusMeters) return false;

      if (
        request.categories.length > 0 &&
        !c.categories.some((cat) => request.categories.includes(cat))
      ) {
        return false;
      }

      if (request.maxPriceLevel != null && (c.priceLevel ?? 0) > request.maxPriceLevel) {
        return false;
      }

      // Simple hard-constraint keyword filter (never inferred — only what
      // the group explicitly confirmed, e.g. a "vegetarian" constraint
      // preference value passed straight through by the caller).
      if (constraints.includes("vegetarian") && c.categories.includes("steakhouse")) {
        return false;
      }

      return true;
    }).sort((a, b) => haversineMeters(request.center, a) - haversineMeters(request.center, b));
  }

  async getPlace(placeId: string): Promise<PlaceCandidate | null> {
    return CANDIDATES.find((c) => c.placeId === placeId) ?? null;
  }
}

export const mockPlacesProvider = new MockPlacesProvider();
