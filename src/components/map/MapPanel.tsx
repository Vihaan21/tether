import { MapPin, AlertTriangle } from "lucide-react";
import { formatDayLabel, formatTime } from "../../lib/format";
import type { StopStatus, TripConflict, TripStop } from "../../types/trip";

const STATUS_COLOR: Record<StopStatus, string> = {
  suggested: "var(--warning)",
  proposed: "var(--text-muted)",
  confirmed: "var(--success)",
  rejected: "var(--danger)",
};

const STATUS_LABEL: Record<StopStatus, string> = {
  suggested: "Suggested",
  proposed: "Proposed",
  confirmed: "Confirmed",
  rejected: "Rejected",
};

const LEGEND_ITEMS: Array<{ label: string; color: string; kind: "dot" | "ring" }> = [
  { label: "Confirmed", color: "var(--success)", kind: "dot" },
  { label: "Proposed", color: "var(--text-muted)", kind: "dot" },
  { label: "Suggested", color: "var(--warning)", kind: "dot" },
  { label: "Conflict", color: "var(--danger)", kind: "ring" },
  { label: "Selected", color: "var(--primary)", kind: "dot" },
];

/**
 * Mapbox is not configured for this demo (Section 10.7), so this renders
 * the required fallback: an ordered, clickable list of stops standing in
 * for markers + route line. Selecting an entry highlights the matching
 * timeline card via onSelect. Markers are visually distinguished by
 * status (confirmed/proposed/suggested), plus an added ring treatment for
 * stops with an unresolved conflict and a filled/primary treatment for the
 * currently selected stop, per Section 10.7.
 */
export function MapPanel({
  stops,
  conflicts = [],
  selectedStopId,
  onSelect,
}: {
  stops: TripStop[];
  conflicts?: TripConflict[];
  selectedStopId: string | null;
  onSelect: (stopId: string) => void;
}) {
  if (stops.length === 0) {
    return (
      <div className="rounded-card border border-border bg-surface p-4 text-sm text-text-muted">
        No route to show yet.
      </div>
    );
  }

  function hasConflict(stopId: string): boolean {
    return conflicts.some((c) => !c.resolved && c.affectedStopIds.includes(stopId));
  }

  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs uppercase tracking-wide text-text-muted">Route summary</p>
        <span className="text-[11px] text-text-muted">Map view unavailable — showing ordered stops</span>
      </div>

      <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 border-b border-border pb-3 text-[11px] text-text-muted">
        {LEGEND_ITEMS.map((item) => (
          <span key={item.label} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={
                item.kind === "ring"
                  ? { border: `2px solid ${item.color}`, backgroundColor: "transparent" }
                  : { backgroundColor: item.color }
              }
            />
            {item.label}
          </span>
        ))}
      </div>

      <ol className="flex flex-col gap-0">
        {stops.map((stop, i) => {
          const conflicted = hasConflict(stop.id);
          const isSelected = stop.id === selectedStopId;
          const markerColor = isSelected ? "var(--primary)" : STATUS_COLOR[stop.status];
          return (
            <li key={stop.id} className="relative flex gap-3 pb-3 last:pb-0">
              {i < stops.length - 1 && (
                <span aria-hidden="true" className="absolute left-[9px] top-5 h-full w-px bg-border" />
              )}
              <button
                type="button"
                onClick={() => onSelect(stop.id)}
                aria-label={`Select ${stop.name} on the timeline. Status: ${STATUS_LABEL[stop.status]}${
                  conflicted ? ". Has a schedule conflict" : ""
                }${isSelected ? ". Currently selected" : ""}`}
                className={`mt-1 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border-2 ${
                  conflicted ? "ring-2 ring-danger/50 ring-offset-1 ring-offset-surface" : ""
                }`}
                style={{
                  borderColor: conflicted ? "var(--danger)" : markerColor,
                  backgroundColor: isSelected ? markerColor : "transparent",
                }}
              >
                {conflicted ? (
                  <AlertTriangle
                    size={10}
                    style={{ color: isSelected ? "var(--on-primary)" : "var(--danger)" }}
                  />
                ) : (
                  <MapPin size={10} style={{ color: isSelected ? "var(--on-primary)" : markerColor }} />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelect(stop.id)}
                className={`flex-1 rounded-md px-2 py-1 text-left text-xs transition-colors ${
                  isSelected ? "bg-primary-soft/40" : "hover:bg-surface-hover"
                }`}
              >
                <span className="font-medium text-text-primary">{stop.name}</span>
                <span className="ml-1.5 text-text-muted">
                  {formatDayLabel(stop.day)} · {formatTime(stop.startTime)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
