import type { RouteRequest, RouteResult, TravelMode } from "./routingProvider";
// Average speed in km/h per mode (rough NYC-realistic assumptions), plus a
// fixed overhead in minutes (waiting/boarding/parking).
const MODE_PROFILE: Record<TravelMode, { kmh: number; overheadMinutes: number; costPerKm: number; baseCost: number; reliability: "high" | "medium" | "low" }> = {
  walk: { kmh: 4.8, overheadMinutes: 0, costPerKm: 0, baseCost: 0, reliability: "high" },
  transit: { kmh: 22, overheadMinutes: 6, costPerKm: 0, baseCost: 2.9, reliability: "medium" },
  uber: { kmh: 28, overheadMinutes: 4, costPerKm: 1.9, baseCost: 5, reliability: "high" },
  rental_car: { kmh: 30, overheadMinutes: 8, costPerKm: 0.6, baseCost: 12, reliability: "medium" },
  bike: { kmh: 15, overheadMinutes: 2, costPerKm: 0, baseCost: 0, reliability: "medium" },
  ferry: { kmh: 25, overheadMinutes: 10, costPerKm: 0, baseCost: 4.5, reliability: "medium" },
  other: { kmh: 20, overheadMinutes: 5, costPerKm: 0.5, baseCost: 3, reliability: "low" },
};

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

/** 15-minute time bucket string, used as part of the cache key. */
function timeBucket(date: Date | undefined): string {
  if (!date) return "no-time";
  const bucketMinutes = Math.floor((date.getUTCHours() * 60 + date.getUTCMinutes()) / 15) * 15;
  return `tb-${date.toISOString().slice(0, 10)}-${bucketMinutes}`;
}

export function buildRouteCacheKey(req: RouteRequest): string {
  const round = (n: number) => n.toFixed(4);
  return [
    `${round(req.origin.lat)},${round(req.origin.lng)}`,
    `${round(req.destination.lat)},${round(req.destination.lng)}`,
    req.mode,
    timeBucket(req.departureTime),
  ].join("|");
}

export function estimateRoute(req: RouteRequest): RouteResult {
  const profile = MODE_PROFILE[req.mode] ?? MODE_PROFILE.other;
  const distanceMeters = haversineMeters(req.origin, req.destination);
  // Real streets are never a straight line — apply a fixed 1.35x detour
  // factor to approximate real routing distance from great-circle distance.
  const routeDistanceMeters = distanceMeters * 1.35;
  const travelMinutes = (routeDistanceMeters / 1000 / profile.kmh) * 60 + profile.overheadMinutes;
  const estimatedCostPerPerson =
    profile.baseCost + (routeDistanceMeters / 1000) * profile.costPerKm;

  return {
    durationMinutes: Math.round(travelMinutes),
    distanceMeters: Math.round(routeDistanceMeters),
    estimatedCostPerPerson: Math.round(estimatedCostPerPerson * 100) / 100,
    reliability: profile.reliability,
    routePolyline: null,
    provider: "mock",
  };
}
