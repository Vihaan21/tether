import { dayDate, formatCurrency, formatDuration, formatShortDate, formatTime, formatWeekday } from "./format";
import { MODE_LABEL, stopsOnDay } from "./plan";
import type { TransportLeg, Trip, TripStop } from "../types/trip";

const TRAVEL_MODE: Partial<Record<TransportLeg["mode"], string>> = { walk: "walking", transit: "transit", ferry: "transit", uber: "driving", rental_car: "driving", bike: "bicycling" };

/** Opens Google Maps: directions from the stop before, or the place itself for the first stop of a day. */
export function mapLink(stop: TripStop, from?: TripStop): string {
  const at = (s: TripStop) => `${s.lat},${s.lng}`;
  if (!from) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(at(stop))}`;
  const mode = TRAVEL_MODE[stop.transportFromPrevious?.mode ?? "transit"] ?? "transit";
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(at(from))}&destination=${encodeURIComponent(at(stop))}&travelmode=${mode}`;
}

/** The plan as plain text, for pasting into whatever chat the group really uses. */
export function itineraryText(trip: Trip, stops: TripStop[]): string {
  const days = [...new Set(stops.map((s) => s.day))].sort((a, b) => a - b);
  const blocks = days.map((day) => {
    const date = dayDate(trip.startDate, day);
    const lines = stopsOnDay(stops, day).map((s, i) => {
      const leg = i > 0 ? s.transportFromPrevious : null;
      const details = [leg && `${formatDuration(leg.durationMinutes)} ${MODE_LABEL[leg.mode]}`, s.estimatedCostPerPerson != null && formatCurrency(s.estimatedCostPerPerson)].filter(Boolean);
      return `${formatTime(s.startTime)}  ${s.name}${details.length ? ` (${details.join(", ")})` : ""}`;
    });
    return [`${formatWeekday(date)}, ${formatShortDate(date)}`, ...lines].join("\n");
  });
  return [`${trip.name}: ${trip.destination}`, ...blocks].join("\n\n");
}
