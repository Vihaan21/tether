import { dayDate } from "./format";
import type { TransportLeg, Trip, TripStop } from "../types/trip";

const MINUTE = 60000;

/** Each day is its own line, like a transit map. No green, yellow or red: those mean status. */
const DAY_COLORS = ["#4DA3FF", "#F5F9FF", "#A394FF", "#5FD4E6", "#F0A6CC", "#8FA9C4"];
export const dayColor = (day: number): string => DAY_COLORS[(day - 1) % DAY_COLORS.length];

export function tripDayCount(trip: Trip): number {
  return Math.max(1, Math.round((trip.endDate.getTime() - trip.startDate.getTime()) / 86400000) + 1);
}

export function stopsOnDay(stops: TripStop[], day: number): TripStop[] {
  return stops
    .filter((s) => s.day === day && s.status !== "rejected")
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
}

export const toHhMm = (d: Date): string =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function atTime(trip: Trip, day: number, hhMm: string): Date {
  const [hours, minutes] = hhMm.split(":").map(Number);
  const d = dayDate(trip.startDate, day);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

const roundTo5 = (ms: number): Date => new Date(Math.ceil(ms / (5 * MINUTE)) * 5 * MINUTE);

/** Where something lands when dropped after a stop, or at the start or end of a day. */
export function slotFor(
  trip: Trip,
  stops: TripStop[],
  day: number,
  after: TripStop | "start" | "end",
  durationMinutes = 60,
): Date {
  const others = stopsOnDay(stops, day);
  if (others.length === 0) return atTime(trip, day, "11:00");
  if (after === "start") {
    return roundTo5(others[0].startTime.getTime() - (durationMinutes + 15) * MINUTE);
  }
  const anchor = after === "end" ? others[others.length - 1] : after;
  return roundTo5(anchor.endTime.getTime() + 15 * MINUTE);
}

export const minutesBetween = (a: Date, b: Date): number => Math.round((b.getTime() - a.getTime()) / MINUTE);

export const MODE_LABEL: Record<TransportLeg["mode"], string> = {
  walk: "walk",
  transit: "by subway or bus",
  uber: "by Uber",
  rental_car: "by car",
  bike: "by bike",
  ferry: "by ferry",
  other: "travel",
};
