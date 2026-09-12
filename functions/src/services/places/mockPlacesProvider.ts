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

// Generic per-category name templates used to synthesize candidates near
// an arbitrary center (see syntheticCandidatesNear below). The fixed
// CANDIDATES above stay NYC-pinned so seeded/gap-fill fixtures (which
// reference them by placeId) keep working; this covers every other
// destination so "nearby suggestions" never comes back empty just because
// a trip isn't in New York (SPEC.md Section 18 — demo must never depend on
// a live API, and that includes not silently degrading to nothing).
const SYNTHETIC_TEMPLATES: Record<string, string[]> = {
  food: ["Corner Bistro", "The Local Kitchen", "Riverside Café", "Market Street Eatery"],
  activity: ["City Museum", "Old Town Walking Tour", "Central Gallery", "Heritage House"],
  outdoor: ["Riverside Park", "Botanical Gardens", "Scenic Overlook Trail"],
  shopping: ["Artisan Market Hall", "Main Street Boutiques"],
  market: ["Farmers Market Square", "Night Market Row"],
};

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) hash = input.charCodeAt(i) + ((hash << 5) - hash);
  return Math.abs(hash);
}

// Deterministic offset (same category+center always produces the same
// candidate) so results are stable across repeated searches for one trip.
function offsetCenter(
  center: { lat: number; lng: number },
  seed: number,
  maxMeters: number,
): { lat: number; lng: number } {
  const angle = (seed % 360) * (Math.PI / 180);
  const distance = (seed % 1000) / 1000 * maxMeters;
  const dLat = (distance * Math.cos(angle)) / 111320;
  const dLng = (distance * Math.sin(angle)) / (111320 * Math.cos((center.lat * Math.PI) / 180));
  return { lat: center.lat + dLat, lng: center.lng + dLng };
}

function syntheticCandidatesNear(
  center: { lat: number; lng: number },
  categories: string[],
  radiusMeters: number,
): PlaceCandidate[] {
  const wantedCategories = categories.length > 0 ? categories : Object.keys(SYNTHETIC_TEMPLATES);
  const out: PlaceCandidate[] = [];
  for (const category of wantedCategories) {
    const names = SYNTHETIC_TEMPLATES[category];
    if (!names) continue;
    for (const name of names) {
      const seed = hashSeed(`${center.lat.toFixed(3)},${center.lng.toFixed(3)},${name}`);
      const { lat, lng } = offsetCenter(center, seed, Math.min(radiusMeters * 0.8, 2500));
      out.push({
        placeId: `mock-${category}-${hashSeed(name)}-${center.lat.toFixed(3)}-${center.lng.toFixed(3)}`,
        name,
        categories: [category],
        lat,
        lng,
        rating: 4 + ((seed % 10) / 10) * 0.9,
        reviewCount: 200 + (seed % 5000),
        priceLevel: 1 + (seed % 3),
        estimatedCostPerPerson: category === "outdoor" ? 0 : 8 + (seed % 6) * 5,
        openAtRequestedTime: true,
        providerAttribution: "Mock Places Data",
        providerUrl: null,
        imageUrl: null,
      });
    }
  }
  return out;
}

export class MockPlacesProvider implements PlacesProvider {
  async searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]> {
    const constraints = request.hardConstraints.map((c) => c.toLowerCase());

    function passesFilters(c: PlaceCandidate): boolean {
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
    }

    const fixedMatches = CANDIDATES.filter((c) => {
      const distance = haversineMeters(request.center, { lat: c.lat, lng: c.lng });
      if (distance > request.radiusMeters) return false;
      if (
        request.categories.length > 0 &&
        !c.categories.some((cat) => request.categories.includes(cat))
      ) {
        return false;
      }
      return passesFilters(c);
    });

    // The fixed NYC set covers this search — keep behavior identical for
    // the seeded NYC Weekend demo trip.
    if (fixedMatches.length > 0) {
      return fixedMatches.sort(
        (a, b) => haversineMeters(request.center, a) - haversineMeters(request.center, b),
      );
    }

    // Any other destination: synthesize plausible nearby candidates so the
    // suggestions tray is never empty just because a trip isn't in NYC.
    return syntheticCandidatesNear(request.center, request.categories, request.radiusMeters).filter(
      passesFilters,
    );
  }

  async getPlace(placeId: string): Promise<PlaceCandidate | null> {
    return CANDIDATES.find((c) => c.placeId === placeId) ?? null;
  }
}

export const mockPlacesProvider = new MockPlacesProvider();
