/**
 * Routing provider interface — docs/SPEC.md Section 13.1.
 * Real providers (Google Routes / Mapbox Directions) would implement this
 * same interface; only MockRoutingProvider is implemented for the hackathon
 * (PLACES_PROVIDER/ROUTING_PROVIDER env vars default to "mock").
 */

export type TravelMode =
  | "walk"
  | "transit"
  | "uber"
  | "rental_car"
  | "bike"
  | "ferry"
  | "other";

export type RouteRequest = {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  mode: TravelMode;
  departureTime?: Date;
};

export type RouteResult = {
  durationMinutes: number;
  distanceMeters?: number;
  estimatedCostPerPerson?: number | null;
  reliability: "high" | "medium" | "low";
  routePolyline?: string | null;
  provider: "mock" | "google_routes" | "mapbox";
};

export interface RoutingProvider {
  getTravelTime(request: RouteRequest): Promise<RouteResult>;
}
