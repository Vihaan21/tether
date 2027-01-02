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
    ["place-superiority-burger", "Superiority Burger", ["food"], 40.7267, -73.9836, 4.5, 2100, 2, 20],
    ["place-morgan-library", "The Morgan Library", ["museum", "activity"], 40.7492, -73.9814, 4.7, 5200, 2, 25],
    ["place-village-vanguard", "Village Vanguard", ["nightlife", "activity"], 40.7361, -74.0018, 4.7, 3100, 3, 40],
    ["place-cookshop", "Cookshop", ["food"], 40.7454, -74.0054, 4.4, 2600, 2, 32],
    ["place-bubbys", "Bubby's High Line", ["food"], 40.7397, -74.0078, 4.3, 2900, 2, 28],
    ["place-chelsea-galleries", "Chelsea Gallery District", ["museum", "activity"], 40.7489, -74.0054, 4.5, 900, 0, 0],
    // Already in the sample weekend, so these only come up once its plan is cleared.
    ["place-chelsea-market", "Chelsea Market", ["food", "market", "shopping"], 40.7424, -74.0061, 4.6, 18700, 2, 18],
    ["place-highline", "The High Line", ["outdoor", "activity", "scenic"], 40.7465, -74.0053, 4.7, 28000, 0, 0],
    ["place-whitney", "Whitney Museum", ["museum", "activity"], 40.7396, -74.0089, 4.6, 6100, 2, 30],
    ["place-julianas", "Juliana's Pizza", ["food"], 40.7027, -73.9934, 4.5, 7400, 2, 34],
    ["place-diner", "Diner", ["food"], 40.7107, -73.9654, 4.5, 1450, 3, 48],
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
  servesVegetarianFood: categories.includes("food") ? placeId !== "place-katzs" : null,
  openAtRequestedTime: null, // typical hours apply (see likelyOpen)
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

// Generic stand-ins for every other city, so a trip outside New York never
// opens to an empty list. [name, categories (display category first)]
const SYNTHETIC_PLACES: Array<[string, string[]]> = [
  ["Corner Bistro", ["food"]],
  ["The Local Kitchen", ["food"]],
  ["Riverside Café", ["food"]],
  ["Market Street Eatery", ["food"]],
  ["Garden Terrace", ["food"]],
  ["Station Grill", ["food"]],
  ["Harbor Kitchen", ["food"]],
  ["The Corner Table", ["food"]],
  ["City Museum", ["museum", "activity"]],
  ["Central Gallery", ["museum", "activity"]],
  ["Old Town Walking Tour", ["activity"]],
  ["Heritage House", ["activity"]],
  ["Riverside Park", ["outdoor", "scenic"]],
  ["Botanical Gardens", ["outdoor", "scenic"]],
  ["Hilltop Viewpoint", ["scenic", "outdoor"]],
  ["Artisan Hall", ["shopping"]],
  ["Main Street Boutiques", ["shopping"]],
  ["Farmers Market Square", ["market", "food"]],
  ["Late Night Jazz Room", ["nightlife"]],
];

const OUT_OF_TOWN_METERS = 10000;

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
): PlaceCandidate[] {
  const at = `${center.lat.toFixed(3)},${center.lng.toFixed(3)}`;
  return SYNTHETIC_PLACES
    .filter(([, kinds]) => categories.length === 0 || kinds.some((k) => categories.includes(k)))
    .map(([name, kinds]) => {
      const seed = hashSeed(`${at},${name}`);
      const free = kinds.includes("outdoor");
      return {
        placeId: `mock-${hashSeed(name)}-${at.replace(",", "-")}`,
        name,
        categories: kinds,
        ...offsetCenter(center, seed, 2400),
        rating: Math.round((4 + ((seed % 10) / 10) * 0.9) * 10) / 10,
        reviewCount: 200 + (seed % 5000),
        priceLevel: free ? 0 : 1 + (seed % 3),
        estimatedCostPerPerson: free ? 0 : 8 + (seed % 6) * 5,
        servesVegetarianFood: null,
        openAtRequestedTime: null,
        providerAttribution: "Sample data",
        providerUrl: null,
        imageUrl: null,
      };
    });
}

export class MockPlacesProvider implements PlacesProvider {
  async searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]> {
    // Group rules are applied by the shared scoring code; this only searches.
    const passesFilters = (c: PlaceCandidate) => request.maxPriceLevel == null || (c.priceLevel ?? 0) <= request.maxPriceLevel;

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

    // The fixed New York set covers this search.
    if (fixedMatches.length > 0) {
      return fixedMatches.sort(
        (a, b) => haversineMeters(request.center, a) - haversineMeters(request.center, b),
      );
    }

    // Any other destination: synthesize plausible nearby candidates so the
    // suggestions tray is never empty just because a trip isn't in NYC.
    const { center, categories, radiusMeters } = request;
    // A stop on a day trip out of town gets places of its own.
    const inTown = request.anchor && haversineMeters(request.anchor, center) < OUT_OF_TOWN_METERS;
    return syntheticCandidatesNear(inTown ? request.anchor! : center, categories).filter(
      (c) => passesFilters(c) && haversineMeters(center, c) <= Math.max(radiusMeters, 2400),
    );
  }

  async getPlace(placeId: string): Promise<PlaceCandidate | null> {
    return CANDIDATES.find((c) => c.placeId === placeId) ?? null;
  }
}

export const mockPlacesProvider = new MockPlacesProvider();
