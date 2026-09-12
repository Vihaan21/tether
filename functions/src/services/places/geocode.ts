/**
 * Destination geocoding — turns a trip's free-text `destination` into a
 * lat/lng center for the nearby-suggestions pipeline (suggestionsAnalysis.ts).
 *
 * Uses the Google Geocoding API with the same GOOGLE_MAPS_API_KEY as
 * googlePlacesProvider.ts. Matches this codebase's "never depend on a live
 * external API succeeding" rule (CLAUDE.md / SPEC.md Section 18): when
 * USE_MOCK_PROVIDERS is on, the key is missing, or the request fails for
 * any reason, this falls back to a fixed demo-safe center (the same NYC
 * cluster mockPlacesProvider's candidates live in) rather than throwing —
 * a failed/unconfigured geocode must never block trip creation or leave
 * the suggestions pipeline permanently stuck.
 */
import { logger } from "firebase-functions/v2";
import { config } from "../../config";

const GEOCODE_ENDPOINT = "https://maps.googleapis.com/maps/api/geocode/json";

const MOCK_CENTER = { lat: 40.7128, lng: -74.006 };

type GeocodeResult = { lat: number; lng: number };

export async function geocodeDestination(destination: string): Promise<GeocodeResult> {
  if (config.useMockProviders || !config.googleMapsApiKey) {
    return MOCK_CENTER;
  }

  try {
    const url = `${GEOCODE_ENDPOINT}?address=${encodeURIComponent(destination)}&key=${config.googleMapsApiKey}`;
    const res = await fetch(url);
    if (!res.ok) {
      logger.warn("geocodeDestination: non-OK response, falling back to mock center", {
        destination,
        status: res.status,
      });
      return MOCK_CENTER;
    }

    const json = (await res.json()) as {
      status: string;
      results?: Array<{ geometry?: { location?: { lat: number; lng: number } } }>;
    };
    const location = json.results?.[0]?.geometry?.location;
    if (json.status !== "OK" || !location) {
      logger.warn("geocodeDestination: no result, falling back to mock center", {
        destination,
        status: json.status,
      });
      return MOCK_CENTER;
    }

    return { lat: location.lat, lng: location.lng };
  } catch (err) {
    logger.error("geocodeDestination: request failed, falling back to mock center", {
      destination,
      error: err instanceof Error ? err.message : String(err),
    });
    return MOCK_CENTER;
  }
}
