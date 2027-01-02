import { fetchJson } from "../../utils/http";
/**
 * Real Google Routes provider — docs/SPEC.md Section 13.1 (Phase 5 stretch
 * item #5: real routing-provider integration). Implements the same
 * RoutingProvider interface as MockRoutingProvider, selected via
 * providerFactory.ts when ROUTING_PROVIDER=google and GOOGLE_MAPS_API_KEY
 * is set — both default to mock, so this never runs in the demo unless
 * explicitly configured (CLAUDE.md: "never make the demo depend on a live
 * external API").
 *
 * Uses the Routes API "Compute Routes" endpoint (SPEC.md Section 6/13.1's
 * stated preference). Duration/distance come from the real API; per-person
 * cost is still an *estimate* (Google Routes doesn't return rideshare/
 * transit fares) using the same per-mode cost model as the mock provider,
 * applied to the real distance — SPEC.md Section 13.1: "Do not imply Uber
 * price quotes are live. Use 'estimated rideshare cost' if mocked or
 * modeled" applies here too, real duration or not.
 *
 * Server-side only; GOOGLE_MAPS_API_KEY never reaches client code.
 * Results are cached the same way as mock results (routeCache/{cacheKey}),
 * which also reduces real API spend on repeated drags of the same stop.
 */
import { config } from "../../config";
import { getCachedRoute, setCachedRoute } from "../cache/routeCache";
import { buildRouteCacheKey } from "./routeModel";
import type { RouteRequest, RouteResult, RoutingProvider, TravelMode } from "./routingProvider";

const ROUTES_ENDPOINT = "https://routes.googleapis.com/directions/v2:computeRoutes";

// Google Routes API's travelMode enum has no rideshare/ferry/rental-car
// concept — approximated to the closest supported mode. Documented
// simplification, not a claim of precision.
const GOOGLE_TRAVEL_MODE: Record<TravelMode, string> = {
  walk: "WALK",
  transit: "TRANSIT",
  bike: "BICYCLE",
  uber: "DRIVE",
  rental_car: "DRIVE",
  ferry: "TRANSIT",
  other: "DRIVE",
};

// Per-person cost still has to be *estimated* (Google Routes returns no
// fare data) — kept in sync with MockRoutingProvider's MODE_PROFILE cost
// figures intentionally, so switching providers doesn't also silently
// change cost estimates mid-demo.
const MODE_COST: Record<TravelMode, { baseCost: number; costPerKm: number; reliability: "high" | "medium" | "low" }> = {
  walk: { baseCost: 0, costPerKm: 0, reliability: "high" },
  transit: { baseCost: 2.9, costPerKm: 0, reliability: "medium" },
  uber: { baseCost: 5, costPerKm: 1.9, reliability: "high" },
  rental_car: { baseCost: 12, costPerKm: 0.6, reliability: "medium" },
  bike: { baseCost: 0, costPerKm: 0, reliability: "medium" },
  ferry: { baseCost: 4.5, costPerKm: 0, reliability: "medium" },
  other: { baseCost: 3, costPerKm: 0.5, reliability: "low" },
};

type ComputeRoutesResponse = {
  routes?: Array<{
    duration?: string; // e.g. "930s"
    distanceMeters?: number;
    polyline?: { encodedPolyline?: string };
  }>;
};

function parseDurationSeconds(duration: string | undefined): number | null {
  if (!duration) return null;
  const match = duration.match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Number(match[1]) : null;
}

export function buildGoogleRouteRequest(request: RouteRequest, now = new Date()) {
  const travelMode = GOOGLE_TRAVEL_MODE[request.mode];
  let departure = request.departureTime;
  if (departure && !Number.isFinite(departure.getTime())) departure = undefined;
  if (departure && travelMode === "TRANSIT") {
    const week = 7 * 86400000;
    const earliest = now.getTime() - week;
    const latest = now.getTime() + 100 * 86400000;
    let instant = departure.getTime();
    if (instant < earliest) instant += Math.ceil((earliest - instant) / week) * week;
    if (instant > latest) instant -= Math.ceil((instant - latest) / week) * week;
    departure = new Date(instant);
  } else if (departure && departure.getTime() <= now.getTime()) {
    departure = undefined;
  }
  return {
    origin: { location: { latLng: { latitude: request.origin.lat, longitude: request.origin.lng } } },
    destination: { location: { latLng: { latitude: request.destination.lat, longitude: request.destination.lng } } },
    travelMode,
    ...(departure ? { departureTime: departure.toISOString() } : {}),
  };
}

export class GoogleRoutingProvider implements RoutingProvider {
  async getTravelTime(request: RouteRequest): Promise<RouteResult> {
    if (!config.googleMapsApiKey) {
      throw new Error("GoogleRoutingProvider: GOOGLE_MAPS_API_KEY is not configured");
    }

    const cacheKey = `google:${buildRouteCacheKey(request)}`;
    const cached = await getCachedRoute(cacheKey);
    if (cached) return cached;

    const body = buildGoogleRouteRequest(request);
    const json = await fetchJson<ComputeRoutesResponse>(ROUTES_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": config.googleMapsApiKey,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify(body),
    });
    const route = json.routes?.[0];
    const durationSeconds = parseDurationSeconds(route?.duration);
    if (!route || durationSeconds == null) {
      throw new Error("GoogleRoutingProvider: no route returned");
    }

    const distanceMeters = route.distanceMeters ?? 0;
    const costProfile = MODE_COST[request.mode] ?? MODE_COST.other;
    const estimatedCostPerPerson = costProfile.baseCost + (distanceMeters / 1000) * costProfile.costPerKm;

    const result: RouteResult = {
      durationMinutes: Math.round(durationSeconds / 60),
      distanceMeters,
      estimatedCostPerPerson: Math.round(estimatedCostPerPerson * 100) / 100,
      reliability: costProfile.reliability,
      routePolyline: route.polyline?.encodedPolyline ?? null,
      provider: "google_routes",
    };

    await setCachedRoute(cacheKey, result);
    return result;
  }
}

export const googleRoutingProvider = new GoogleRoutingProvider();
