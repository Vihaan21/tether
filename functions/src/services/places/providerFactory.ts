/**
 * Places provider selection — docs/SPEC.md Section 13.2. Defaults to
 * `mock` (PLACES_PROVIDER env var, functions/src/config.ts) so the demo
 * never depends on this; `google` requires GOOGLE_MAPS_API_KEY too, and
 * even then every call is wrapped with automatic fallback to the mock
 * provider on failure or an empty result (see providerResilience.ts /
 * SPEC.md Section 25: "If places search fails ... use seeded/demo
 * candidates").
 */
import { config } from "../../config";
import { withProviderFallback } from "../providerResilience";
import { mockPlacesProvider } from "./mockPlacesProvider";
import { googlePlacesProvider } from "./googlePlacesProvider";
import type { PlaceCandidate, PlaceSearchRequest, PlacesProvider } from "./placesProvider";

class ResilientPlacesProvider implements PlacesProvider {
  searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]> {
    return withProviderFallback<PlaceCandidate[]>({
      providerName: "GooglePlacesProvider",
      primary: () => googlePlacesProvider.searchCandidates(request),
      fallback: () => mockPlacesProvider.searchCandidates(request),
      isEmpty: (result) => result.length === 0,
    });
  }

  getPlace(placeId: string): Promise<PlaceCandidate | null> {
    return withProviderFallback<PlaceCandidate | null>({
      providerName: "GooglePlacesProvider",
      primary: () => googlePlacesProvider.getPlace(placeId),
      fallback: () => mockPlacesProvider.getPlace(placeId),
      isEmpty: (result) => result === null,
    });
  }
}

const resilientGooglePlacesProvider = new ResilientPlacesProvider();

export function getPlacesProvider(): PlacesProvider {
  // USE_MOCK_PROVIDERS=true (the demo default) always wins, even if
  // PLACES_PROVIDER was set to "google" — the demo must never depend on a
  // live Places call succeeding (CLAUDE.md / SPEC.md Section 18).
  if (config.useMockProviders) return mockPlacesProvider;
  if (config.placesProvider === "google" && config.googleMapsApiKey) {
    return resilientGooglePlacesProvider;
  }
  return mockPlacesProvider;
}
