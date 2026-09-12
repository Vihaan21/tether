import type { Trip } from "../../types/trip";
import { TripIdCopy } from "./TripIdCopy";

function formatDateRange(start: Date, end: Date): string {
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

export function TripHeader({ trip }: { trip: Trip }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-text-muted">Trip</p>
      <h1 className="mt-1 text-lg font-semibold text-text-primary">{trip.name}</h1>
      <p className="mt-0.5 text-sm text-text-secondary">{trip.destination}</p>
      <p className="mt-1 text-xs text-text-muted">{formatDateRange(trip.startDate, trip.endDate)}</p>
      <div className="mt-2">
        <p className="mb-1 text-[11px] text-text-muted">Share this id so friends can join</p>
        <TripIdCopy tripId={trip.id} />
      </div>
    </div>
  );
}
