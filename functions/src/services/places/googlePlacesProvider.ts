/**
 * Real Google Places provider — docs/SPEC.md Section 13.2 (Phase 5 stretch
 * item #4: real place-provider integration). Implements the same
 * PlacesProvider interface as MockPlacesProvider, selected via
 * providerFactory.ts when PLACES_PROVIDER=google and GOOGLE_MAPS_API_KEY
 * is set — both default to mock.
 *
 * Uses the Places API (New) Nearby Search endpoint. Only official
 * provider-supplied metadata is used (rating, review count, price level,
 * location, Google Maps link) — no scraping, matching SPEC.md Section 15's
 * "Important constraint". `providerAttribution`/`providerUrl` are always
 * populated so the UI can show required attribution per SPEC.md Section
 * 13.2's "Show attribution and provider link when required by the
 * provider."
 *
 * Server-side only; GOOGLE_MAPS_API_KEY never reaches client code.
 */
import { logger } from "firebase-functions/v2";
import { config } from "../../config";
import type { PlaceCandidate, PlaceSearchRequest, PlacesProvider } from "./placesProvider";

const NEARBY_SEARCH_ENDPOINT = "https://places.googleapis.com/v1/places:searchNearby";
const FIELD_MASK =
  "places.id,places.displayName,places.rating,places.userRatingCount,places.priceLevel,places.location,places.googleMapsUri,places.types,places.primaryType";

// Our generic categories -> Google Places (New) included types. Best-effort
// mapping, not a claim of taxonomic precision — several of our categories
// (e.g. "scenic") have no direct Google equivalent.
const CATEGORY_TO_GOOGLE_TYPE: Record<string, string> = {
  food: "restaurant",
  meal: "restaurant",
  shopping: "clothing_store",
  market: "supermarket",
  activity: "tourist_attraction",
  outdoor: "park",
  scenic: "tourist_attraction",
};

const PRICE_LEVEL_MAP: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

// Google Places (New) doesn't return a per-person cost estimate — this is
// a rough placeholder scaled off priceLevel, explicitly an estimate (same
// honesty requirement as every mock/real cost figure elsewhere in this
// codebase — SPEC.md Section 15/29's "external-data disclaimer").
function estimateCostPerPerson(priceLevel: number | null): number | null {
  if (priceLevel == null) return null;
  return priceLevel * 15;
}

type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string;
  types?: string[];
};

function toCandidate(place: GooglePlace): PlaceCandidate | null {
  if (!place.id || !place.location?.latitude || !place.location?.longitude) return null;
  const priceLevel = place.priceLevel ? PRICE_LEVEL_MAP[place.priceLevel] ?? null : null;
  return {
    placeId: place.id,
    name: place.displayName?.text ?? "Unnamed place",
    categories: place.types ?? [],
    lat: place.location.latitude,
    lng: place.location.longitude,
    rating: place.rating ?? null,
    reviewCount: place.userRatingCount ?? null,
    priceLevel,
    estimatedCostPerPerson: estimateCostPerPerson(priceLevel),
    openAtRequestedTime: null, // Places (New) needs a separate opening-hours field mask; not requested here to keep the payload small.
    providerAttribution: "Google Places",
    providerUrl: place.googleMapsUri ?? null,
    imageUrl: null,
  };
}

export class GooglePlacesProvider implements PlacesProvider {
  async searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]> {
    if (!config.googleMapsApiKey) {
      throw new Error("GooglePlacesProvider: GOOGLE_MAPS_API_KEY is not configured");
    }

    const includedTypes = Array.from(
      new Set(request.categories.map((c) => CATEGORY_TO_GOOGLE_TYPE[c]).filter((t): t is string => Boolean(t))),
    );

    const body = {
      includedTypes: includedTypes.length > 0 ? includedTypes : ["tourist_attraction"],
      maxResultCount: 10,
      locationRestriction: {
        circle: {
          center: { latitude: request.center.lat, longitude: request.center.lng },
          radius: Math.min(request.radiusMeters, 50000), // Google's max supported radius
        },
      },
    };

    const res = await fetch(NEARBY_SEARCH_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": config.googleMapsApiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      logger.error("GooglePlacesProvider: non-OK response", { status: res.status });
      throw new Error(`Google Places API error: ${res.status}`);
    }

    const json = (await res.json()) as { places?: GooglePlace[] };
    const candidates = (json.places ?? []).map(toCandidate).filter((c): c is PlaceCandidate => c !== null);

    // Client-side filtering Google's API doesn't do for us: price cap and
    // the same never-inferred hard-constraint keyword filter as the mock
    // provider (SPEC.md Section 3.4 — explicit constraints only).
    const constraints = request.hardConstraints.map((c) => c.toLowerCase());
    return candidates.filter((c) => {
      if (request.maxPriceLevel != null && (c.priceLevel ?? 0) > request.maxPriceLevel) return false;
      if (constraints.includes("vegetarian") && c.categories.includes("steak_house")) return false;
      return true;
    });
  }

  async getPlace(placeId: string): Promise<PlaceCandidate | null> {
    if (!config.googleMapsApiKey) {
      throw new Error("GooglePlacesProvider: GOOGLE_MAPS_API_KEY is not configured");
    }

    const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
      headers: {
        "X-Goog-Api-Key": config.googleMapsApiKey,
        "X-Goog-FieldMask": FIELD_MASK.replace(/places\./g, ""),
      },
    });

    if (res.status === 404) return null;
    if (!res.ok) {
      logger.error("GooglePlacesProvider.getPlace: non-OK response", { status: res.status });
      throw new Error(`Google Places API error: ${res.status}`);
    }

    const place = (await res.json()) as GooglePlace;
    return toCandidate(place);
  }
}

export const googlePlacesProvider = new GooglePlacesProvider();
