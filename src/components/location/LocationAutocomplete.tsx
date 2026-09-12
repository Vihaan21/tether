import { useEffect, useRef, useState } from "react";
import { MapPin, Loader2 } from "lucide-react";

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;

export type LocationValue = {
  name: string;
  lat: number | null;
  lng: number | null;
};

type MapboxFeature = {
  id: string;
  place_name: string;
  center: [number, number];
};

const inputClass =
  "w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none";

/**
 * Destination picker — type-ahead against Mapbox's Geocoding API using the
 * public VITE_MAPBOX_TOKEN (safe client-side; Mapbox tokens are designed to
 * be exposed in the browser, unlike GOOGLE_MAPS_API_KEY which stays
 * server-side per CLAUDE.md). Falls back to a plain text field — with
 * lat/lng resolved server-side by the existing geocodeDestination fallback
 * — when no token is configured, so trip creation never depends on this.
 */
export function LocationAutocomplete({
  value,
  onChange,
  placeholder = "Where are you headed?",
}: {
  value: LocationValue;
  onChange: (value: LocationValue) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState(value.name);
  const [results, setResults] = useState<MapboxFeature[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setQuery(value.name);
  }, [value.name]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function handleInputChange(next: string) {
    setQuery(next);
    onChange({ name: next, lat: null, lng: null });

    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!MAPBOX_TOKEN || next.trim().length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }

    debounceRef.current = setTimeout(() => {
      void search(next);
    }, 300);
  }

  async function search(text: string) {
    if (!MAPBOX_TOKEN) return;
    setLoading(true);
    try {
      const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
        text,
      )}.json?access_token=${MAPBOX_TOKEN}&types=place,locality,region,country&limit=6`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("geocode failed");
      const json = (await res.json()) as { features?: MapboxFeature[] };
      setResults(json.features ?? []);
      setOpen(true);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  function pick(feature: MapboxFeature) {
    setQuery(feature.place_name);
    onChange({ name: feature.place_name, lat: feature.center[1], lng: feature.center[0] });
    setOpen(false);
    setResults([]);
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <MapPin
          size={14}
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          className={`${inputClass} pl-8`}
          value={query}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder={placeholder}
          aria-label="Destination"
          autoComplete="off"
        />
        {loading && (
          <Loader2
            size={14}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-text-muted"
            aria-hidden="true"
          />
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
          {results.map((feature) => (
            <li key={feature.id}>
              <button
                type="button"
                onClick={() => pick(feature)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-text-primary hover:bg-surface-hover"
              >
                <MapPin size={12} className="shrink-0 text-text-muted" aria-hidden="true" />
                <span className="truncate">{feature.place_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!MAPBOX_TOKEN && (
        <p className="mt-1 text-[11px] text-text-muted">
          Type a destination — it'll be located automatically when the trip is created.
        </p>
      )}
    </div>
  );
}
