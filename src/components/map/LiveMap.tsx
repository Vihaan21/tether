import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { dayColor, stopsOnDay } from "../../lib/plan";
import type { TripMapProps } from "./TripMap";

maplibregl.setWorkerUrl(workerUrl);

/** Free vector tiles, no key or account (openfreemap.org). */
const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const GIVE_UP_AFTER_MS = 9000;

export default function LiveMap({
  stops,
  conflicts,
  selectedStopId,
  onSelect,
  onReady,
  onFail,
}: TripMapProps & { onReady: () => void; onFail: () => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const callbacks = useRef({ onSelect, onReady, onFail });
  callbacks.current = { onSelect, onReady, onFail };

  useEffect(() => {
    if (!container.current) return;
    let instance: maplibregl.Map;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        style: STYLE_URL,
        center: [stops[0].lng, stops[0].lat],
        zoom: 11,
        attributionControl: { compact: true },
        cooperativeGestures: true, // plain scrolling moves the plan, not the map
      });
    } catch {
      callbacks.current.onFail(); // no WebGL
      return;
    }
    let reveal: ReturnType<typeof setTimeout> | undefined;
    const giveUp = setTimeout(() => callbacks.current.onFail(), GIVE_UP_AFTER_MS);
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    instance.on("load", () => {
      clearTimeout(giveUp);
      tint(instance);
      setMap(instance);
      reveal = setTimeout(() => callbacks.current.onReady(), 1500);
    });
    // Swap the sketch out once real streets are on screen, or soon after loading on slow machines.
    instance.once("idle", () => callbacks.current.onReady());
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(container.current);
    return () => {
      clearTimeout(giveUp);
      clearTimeout(reveal);
      resize.disconnect();
      setMap(null);
      instance.remove();
    };
    // The map is created once; later stop changes are drawn by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Routes, one line per day.
  useEffect(() => {
    if (!map) return;
    const data: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: [...new Set(stops.map((s) => s.day))].map((day) => ({
        type: "Feature",
        properties: { color: dayColor(day) },
        geometry: { type: "LineString", coordinates: stopsOnDay(stops, day).map((s) => [s.lng, s.lat]) },
      })),
    };
    const source = map.getSource("route") as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    map.addSource("route", { type: "geojson", data });
    map.addLayer({
      id: "route",
      type: "line",
      source: "route",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": ["get", "color"], "line-width": 4 },
    });
  }, [map, stops]);

  // Stations.
  useEffect(() => {
    if (!map) return;
    const markers = stops.map((s) => {
      const conflicted = conflicts.some((c) => !c.resolved && c.affectedStopIds.at(-1) === s.id);
      const selected = s.id === selectedStopId;
      const el = document.createElement("button");
      el.type = "button";
      el.setAttribute("aria-label", `Show ${s.name} in the plan`);
      el.title = s.name;
      const size = selected ? 24 : 18;
      // The dot is small; the button around it is big enough to tap.
      el.style.cssText = `width:28px;height:28px;padding:0;border:0;background:none;display:grid;place-items:center;cursor:pointer;z-index:${selected ? 3 : conflicted ? 2 : 1}`;
      const dot = document.createElement("span");
      dot.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${selected ? "#f5f9ff" : "#07111f"};border:4px solid ${conflicted ? "#ff6b7a" : dayColor(s.day)}`;
      el.append(dot);
      el.addEventListener("click", () => callbacks.current.onSelect(s.id));
      return new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, stops, conflicts, selectedStopId]);

  // Frame the trip when the set of places changes, not on every edit.
  const places = stops.map((s) => `${s.lng},${s.lat}`).sort().join("|");
  useEffect(() => {
    if (!map) return;
    const bounds = new maplibregl.LngLatBounds();
    places.split("|").forEach((p) => bounds.extend(p.split(",").map(Number) as [number, number]));
    map.fitBounds(bounds, { padding: { top: 24, right: 44, bottom: 44, left: 26 }, maxZoom: 14, duration: 500 });
  }, [map, places]);

  return <div ref={container} className="h-full w-full" role="region" aria-label="Map of the plan" />;
}

/** Pulls the stock dark style into the app's navy. */
function tint(map: maplibregl.Map): void {
  for (const layer of map.getStyle().layers) {
    if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", "#0d1b2a");
    else if (layer.type === "fill" && /water/.test(layer.id)) map.setPaintProperty(layer.id, "fill-color", "#07111f");
    else if (layer.type === "fill" && !/building/.test(layer.id)) map.setPaintProperty(layer.id, "fill-color", "#102235");
    else if (layer.type === "fill") map.setPaintProperty(layer.id, "fill-color", "#12263a");
    else if (layer.type === "line" && !/boundary/.test(layer.id)) map.setPaintProperty(layer.id, "line-color", "#1d3850");
  }
}
