/**
 * Destination search. Mapbox when a public token is configured, otherwise
 * Open-Meteo's keyless geocoder (data from GeoNames, CC BY 4.0), so choosing
 * a destination works on every deployment.
 */
export type GeocodeMatch = {
  id: string;
  name: string;
  detail: string;
  lat: number;
  lng: number;
  timeZone?: string;
};

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;
export const geocoderIsKeyless = !MAPBOX_TOKEN;

export async function searchDestinations(text: string, signal: AbortSignal): Promise<GeocodeMatch[]> {
  const q = encodeURIComponent(text.trim());
  if (MAPBOX_TOKEN) {
    const res = await fetch(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${q}.json?access_token=${MAPBOX_TOKEN}&types=place,locality,region&limit=6`,
      { signal },
    );
    if (!res.ok) throw new Error(`Destination search failed (${res.status})`);
    const json = (await res.json()) as {
      features?: Array<{ id: string; text: string; place_name: string; center: [number, number] }>;
    };
    return (json.features ?? []).map((f) => ({
      id: f.id,
      name: f.text,
      detail: f.place_name.split(", ").slice(1).join(", "),
      lng: f.center[0],
      lat: f.center[1],
    }));
  }

  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${q}&count=6`, { signal });
  if (!res.ok) throw new Error(`Destination search failed (${res.status})`);
  const json = (await res.json()) as {
    results?: Array<{
      id: number;
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  };
  return (json.results ?? []).map((r) => ({
    id: String(r.id),
    name: r.name,
    detail: [r.admin1, r.country].filter((part) => part && part !== r.name).join(", "),
    lat: r.latitude,
    lng: r.longitude,
    timeZone: r.timezone,
  }));
}

/** IANA zone for a point, for results that don't carry one (Mapbox). */
export async function lookUpTimeZone(lat: number, lng: number): Promise<string> {
  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&timezone=auto&forecast_days=1`,
    { signal: AbortSignal.timeout(6000) },
  );
  const json = (await res.json()) as { timezone?: string };
  if (!res.ok || !json.timezone) throw new Error("Couldn't look up that destination's time zone. Try again.");
  return json.timezone;
}
