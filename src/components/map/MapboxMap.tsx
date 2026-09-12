import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import type { TripConflict, TripStop } from "../../types/trip";

const STATUS_COLOR: Record<TripStop["status"], string> = {
  suggested: "#f6c85f",
  proposed: "#6f89a2",
  confirmed: "#49d18a",
  rejected: "#ff6b7a",
};

const STATUS_LABEL: Record<TripStop["status"], string> = {
  suggested: "Suggested",
  proposed: "Proposed",
  confirmed: "Confirmed",
  rejected: "Rejected",
};

type RouteLine = {
  type: "Feature";
  properties: Record<string, never>;
  geometry: { type: "LineString"; coordinates: [number, number][] };
};

function emptyLine(): RouteLine {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } };
}

function routeFeature(stops: TripStop[]): RouteLine {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates: stops.map((s) => [s.lng, s.lat]),
    },
  };
}

function markerColor(stop: TripStop, selectedStopId: string | null, conflicted: boolean): string {
  if (conflicted) return "#ff6b7a";
  if (stop.id === selectedStopId) return "#4da3ff";
  return STATUS_COLOR[stop.status];
}

function paintStops(
  map: mapboxgl.Map,
  stops: TripStop[],
  conflicts: TripConflict[],
  selectedStopId: string | null,
  onSelect: (stopId: string) => void,
  markersRef: { current: mapboxgl.Marker[] },
) {
  const source = map.getSource("itinerary-route") as mapboxgl.GeoJSONSource | undefined;
  if (source) source.setData(routeFeature(stops));

  markersRef.current.forEach((m) => m.remove());
  markersRef.current = stops.map((stop) => {
    const conflicted = conflicts.some((c) => !c.resolved && c.affectedStopIds.includes(stop.id));
    const selected = stop.id === selectedStopId;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "tether-map-marker";
    el.setAttribute(
      "aria-label",
      `Select ${stop.name} on the timeline. Status: ${STATUS_LABEL[stop.status]}${
        conflicted ? ". Has a schedule conflict" : ""
      }${selected ? ". Currently selected" : ""}`,
    );
    el.style.cssText = [
      "width:18px",
      "height:18px",
      "padding:0",
      "border-radius:999px",
      `border:2px solid ${markerColor(stop, selectedStopId, conflicted)}`,
      `background:${selected ? markerColor(stop, selectedStopId, conflicted) : "var(--surface)"}`,
      conflicted ? "box-shadow:0 0 0 3px rgba(255,107,122,0.35)" : "",
      "cursor:pointer",
    ]
      .filter(Boolean)
      .join(";");
    el.addEventListener("click", () => onSelect(stop.id));
    return new mapboxgl.Marker({ element: el, anchor: "center" }).setLngLat([stop.lng, stop.lat]).addTo(map);
  });

  if (stops.length === 1) {
    map.easeTo({ center: [stops[0].lng, stops[0].lat], zoom: 13, duration: 400 });
  } else if (stops.length > 1) {
    const bounds = new mapboxgl.LngLatBounds();
    for (const stop of stops) bounds.extend([stop.lng, stop.lat]);
    const pad = Math.min(48, Math.floor(Math.min(map.getContainer().clientWidth, map.getContainer().clientHeight) / 6));
    map.fitBounds(bounds, { padding: Math.max(16, pad), maxZoom: 14, duration: 400 });
  }
}

/**
 * Live Mapbox map — SPEC.md Section 10.7. Only mounted when
 * VITE_MAPBOX_TOKEN is a public pk. token. Markers match stop status /
 * conflict / selection; the line is the ordered itinerary (no live
 * Mapbox Directions call — routing stays server-side).
 */
export function MapboxMap({
  stops,
  conflicts,
  selectedStopId,
  onSelect,
}: {
  stops: TripStop[];
  conflicts: TripConflict[];
  selectedStopId: string | null;
  onSelect: (stopId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const stopsRef = useRef(stops);
  const conflictsRef = useRef(conflicts);
  const selectedRef = useRef(selectedStopId);
  const onSelectRef = useRef(onSelect);
  stopsRef.current = stops;
  conflictsRef.current = conflicts;
  selectedRef.current = selectedStopId;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const token = import.meta.env.VITE_MAPBOX_TOKEN;
    const container = containerRef.current;
    if (!token || !container) return;

    mapboxgl.accessToken = token;
    const map = new mapboxgl.Map({
      container,
      style: "mapbox://styles/mapbox/dark-v11",
      center: [-73.99, 40.72],
      zoom: 12,
      attributionControl: true,
    });
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    const apply = () =>
      paintStops(
        map,
        stopsRef.current,
        conflictsRef.current,
        selectedRef.current,
        (id) => onSelectRef.current(id),
        markersRef,
      );

    const onReady = () => {
      if (!map.getSource("itinerary-route")) {
        map.addSource("itinerary-route", { type: "geojson", data: emptyLine() });
        map.addLayer({
          id: "itinerary-route-line",
          type: "line",
          source: "itinerary-route",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": "#4da3ff",
            "line-width": 3,
            "line-opacity": 0.75,
          },
        });
      }
      map.resize();
      apply();
    };
    if (map.isStyleLoaded()) onReady();
    else map.on("load", onReady);

    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);

    return () => {
      observer.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.isStyleLoaded()) return;
    paintStops(map, stops, conflicts, selectedStopId, (id) => onSelectRef.current(id), markersRef);
  }, [stops, conflicts, selectedStopId]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full min-w-0 overflow-hidden rounded-card [&_.mapboxgl-canvas]:!h-full [&_.mapboxgl-canvas]:!w-full [&_.mapboxgl-ctrl-attrib]:text-[10px] [&_.mapboxgl-ctrl-attrib]:text-text-muted"
      role="img"
      aria-label="Map of itinerary stops"
      style={{ width: "100%" }}
    />
  );
}
