import { lazy, Suspense, useState } from "react";
import { dayColor, stopsOnDay } from "../../lib/plan";
import type { TripConflict, TripStop } from "../../types/trip";

export type TripMapProps = {
  stops: TripStop[];
  conflicts: TripConflict[];
  selectedStopId: string | null;
  onSelect: (id: string) => void;
};

const LiveMap = lazy(() => import("./LiveMap"));

/** Real street map, with a drawn route sketch while it loads and whenever tiles or WebGL are unavailable. */
export function TripMap(props: TripMapProps) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const stops = props.stops.filter((s) => s.status !== "rejected");
  if (stops.length === 0) return null;
  const sketch = <RouteSketch {...props} stops={stops} />;
  return (
    <div className="relative h-32 overflow-hidden rounded-card border border-border bg-surface sm:h-44">
      {state !== "failed" && (
        <Suspense fallback={null}>
          <LiveMap {...props} stops={stops} onReady={() => setState("ready")} onFail={() => setState("failed")} />
        </Suspense>
      )}
      {state !== "ready" && (
        <div className="absolute inset-0 z-10 bg-surface">
          {sketch}
          <p className="absolute bottom-2 left-3 text-sm text-text-muted">
            {state === "failed" ? "Route sketch. The street map isn't available right now." : "Loading map"}
          </p>
        </div>
      )}
    </div>
  );
}

const W = 720;
const H = 256;
const PAD = 40;

function RouteSketch({ stops, conflicts, selectedStopId, onSelect }: TripMapProps) {
  const lats = stops.map((s) => s.lat);
  const lngs = stops.map((s) => s.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const midLng = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const squash = Math.cos((midLat * Math.PI) / 180);
  const spanX = Math.max((Math.max(...lngs) - Math.min(...lngs)) * squash, 0.002);
  const spanY = Math.max(Math.max(...lats) - Math.min(...lats), 0.002);
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const x = (s: TripStop) => W / 2 + (s.lng - midLng) * squash * scale;
  const y = (s: TripStop) => H / 2 - (s.lat - midLat) * scale;
  const days = [...new Set(stops.map((s) => s.day))].sort((a, b) => a - b);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" role="group" aria-label="Route sketch">
      {days.map((day) => (
        <polyline
          key={day}
          points={stopsOnDay(stops, day).map((s) => `${x(s)},${y(s)}`).join(" ")}
          fill="none"
          stroke={dayColor(day)}
          strokeWidth="4"
          strokeLinejoin="round"
        />
      ))}
      {stops.map((s) => {
        const conflicted = conflicts.some((c) => !c.resolved && c.affectedStopIds.at(-1) === s.id);
        return (
          <circle
            key={s.id}
            cx={x(s)}
            cy={y(s)}
            r={s.id === selectedStopId ? 10 : 7}
            fill="rgb(var(--bg))"
            stroke={conflicted ? "rgb(var(--danger))" : dayColor(s.day)}
            strokeWidth="4"
            role="button"
            tabIndex={0}
            aria-label={`Show ${s.name} in the plan`}
            className="cursor-pointer"
            onClick={() => onSelect(s.id)}
            onKeyDown={(e) => e.key === "Enter" && onSelect(s.id)}
          >
            <title>{s.name}</title>
          </circle>
        );
      })}
    </svg>
  );
}
