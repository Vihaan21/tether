import { config } from "../../config";
import { fetchJson } from "../../utils/http";

type GeocodeResult = { lat: number; lng: number };
const CITIES: Record<string, [number, number]> = {
  "new york": [40.7128, -74.006], "los angeles": [34.0522, -118.2437],
  chicago: [41.8781, -87.6298], "san francisco": [37.7749, -122.4194],
  seattle: [47.6062, -122.3321], boston: [42.3601, -71.0589],
  "washington dc": [38.9072, -77.0369], miami: [25.7617, -80.1918],
  denver: [39.7392, -104.9903], austin: [30.2672, -97.7431],
  pittsburgh: [40.4406, -79.9959], philadelphia: [39.9526, -75.1652],
  london: [51.5074, -0.1278], paris: [48.8566, 2.3522],
  rome: [41.9028, 12.4964], barcelona: [41.3874, 2.1686],
  tokyo: [35.6762, 139.6503], singapore: [1.3521, 103.8198],
  sydney: [-33.8688, 151.2093], toronto: [43.6532, -79.3832],
};
export function mockGeocodeDestination(destination: string): GeocodeResult | null {
  let name = destination.toLowerCase().trim().replace(/[.]/g, "").replace(/\s+/g, " ");
  if (/^(nyc|new york(?: city)?)(?:,? (?:ny|new york|usa|us|united states))*$/.test(name)) name = "new york";
  const center = CITIES[name] ?? CITIES[name.split(",")[0].trim()];
  return center ? { lat: center[0], lng: center[1] } : null;
}
export async function geocodeDestination(destination: string): Promise<GeocodeResult | null> {
  if (config.useMockProviders || !config.googleMapsApiKey) return mockGeocodeDestination(destination);
  try {
    const json = await fetchJson<{ status: string; results?: Array<{ geometry?: { location?: GeocodeResult } }> }>(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(destination)}&key=${config.googleMapsApiKey}`,
    );
    const location = json.results?.[0]?.geometry?.location;
    if (json.status !== "OK" || !location || !Number.isFinite(location.lat) || !Number.isFinite(location.lng)) return null;
    return { lat: location.lat, lng: location.lng };
  } catch {
    return null;
  }
}
