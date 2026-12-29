/**
 * Deterministic sample places for demo mode (docs/SPEC.md Section 13.2).
 * Real New York places and coordinates with sample ratings and prices, plus
 * clearly generic stand-ins for every other city. No network, no imports
 * beyond types: the browser demo loads this file directly.
 */
import type { PlaceCandidate, PlaceSearchRequest, PlacesProvider } from "./placesProvider";

// [id, name, categories (display category first), lat, lng, rating, reviews, price level, cost per person]
const CANDIDATES: PlaceCandidate[] = (
  [
    ["place-time-out-market", "Time Out Market", ["food", "market"], 40.7033, -73.9917, 4.5, 11200, 2, 22],
    ["place-brooklyn-flea", "Brooklyn Flea", ["shopping", "market"], 40.703, -73.9885, 4.4, 3200, 1, 15],
    ["place-brooklyn-bridge-park", "Brooklyn Bridge Park", ["outdoor", "activity", "scenic"], 40.7003, -73.9967, 4.8, 24100, 0, 0],
    ["place-domino-park", "Domino Park", ["outdoor", "activity", "scenic"], 40.7146, -73.9677, 4.7, 6400, 0, 0],
    ["place-devocion", "Devoción Coffee", ["food"], 40.7163, -73.9646, 4.6, 3900, 1, 9],
    ["place-transit-museum", "New York Transit Museum", ["museum", "activity"], 40.6905, -73.99, 4.7, 5800, 1, 10],
    ["place-tenement-museum", "Tenement Museum", ["museum", "activity"], 40.7188, -73.9901, 4.7, 6900, 2, 30],
    ["place-katzs", "Katz's Delicatessen", ["food"], 40.7223, -73.9874, 4.5, 41000, 2, 30],
    ["place-strand", "Strand Bookstore", ["shopping", "activity"], 40.7332, -73.9907, 4.7, 19800, 1, 15],
    ["place-little-island", "Little Island", ["outdoor", "activity", "scenic"], 40.742, -74.0107, 4.6, 15300, 0, 0],
    ["place-union-square-market", "Union Square Greenmarket", ["market", "food"], 40.7365, -73.9903, 4.7, 8800, 1, 12],
    ["place-halal-guys", "The Halal Guys", ["food"], 40.7618, -73.9793, 4.3, 24500, 1, 12],
  ] as Array<[string, string, string[], number, number, number, number, number, number]>
).map(([placeId, name, categories, lat, lng, rating, reviewCount, priceLevel, estimatedCostPerPerson]) => ({
  placeId,
  name,
  categories,
  lat,
  lng,
  rating,
  reviewCount,
  priceLevel,
  estimatedCostPerPerson,
  openAtRequestedTime: true,
  providerAttribution: "Sample data",
  providerUrl: null,
  imageUrl: null,
}));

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
  museum: ["History Museum", "Museum of Modern Art & Design"],
  scenic: ["Hilltop Viewpoint"],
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
        providerAttribution: "Sample data",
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
      if (
        (constraints.includes("vegetarian") || constraints.includes("vegan")) &&
        c.placeId === "place-katzs"
      ) {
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
