import { dayDate } from "./format";
import { likelyOpen } from "../../functions/src/services/analysis/placeFit";
import { estimateRoute } from "../../functions/src/services/routing/routeModel";
import type { TransportLeg, Trip, TripPoll, TripStop } from "../types/trip";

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

/** Days with nothing planned, for Tether to offer a draft. */
export function emptyDays(trip: Trip, stops: TripStop[]): number[] {
  return Array.from({ length: tripDayCount(trip) }, (_, i) => i + 1).filter((day) => stopsOnDay(stops, day).length === 0);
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

/** Whether a place is usually open for a visit starting then. Typical hours for its kind, not its own. */
export function usuallyOpen(place: Point & { category: string; categories?: string[] }, start: Date, minutes = 60): boolean {
  return likelyOpen({ ...place, categories: place.categories?.length ? place.categories : [place.category] }, start, minutes);
}

type Point = { lat: number; lng: number };

/** Minutes to leave between two places: the trip there plus Tether's ten-minute cushion. */
function minutesApart(from: Point, to: Point): number {
  const by = (mode: "walk" | "transit") => estimateRoute({ origin: from, destination: to, mode }).durationMinutes;
  const walk = by("walk");
  // Between 15 and 30 minutes it could be either, depending on how far this group walks.
  const travel = walk <= 15 ? walk : walk <= 30 ? Math.max(walk, by("transit")) : by("transit");
  return Math.max(15, travel + 10);
}

/** Where something lands when dropped after a stop, or at the start or end of a day. */
export function slotFor(
  trip: Trip,
  stops: TripStop[],
  day: number,
  after: TripStop | "start" | "end",
  durationMinutes = 60,
  place?: Point,
): Date {
  const apart = (stop: TripStop) => (place ? minutesApart(stop, place) : 15);
  const others = stopsOnDay(stops, day);
  if (others.length === 0) return atTime(trip, day, "11:00");
  if (after === "start") {
    const latest = others[0].startTime.getTime() - (durationMinutes + apart(others[0])) * MINUTE;
    return new Date(Math.floor(latest / (5 * MINUTE)) * 5 * MINUTE);
  }
  const anchor = after === "end" ? others[others.length - 1] : after;
  return roundTo5(anchor.endTime.getTime() + apart(anchor) * MINUTE);
}

const VISIT_MINUTES = 75; // the longest a newly added place starts out at

/**
 * A day and time for a place somebody wants to add: when it's likely open and
 * reachable, on the emptiest day that has room. Falls back to the end of the emptiest day.
 */
export function bestSlot(trip: Trip, stops: TripStop[], place: Point & { category: string; categories?: string[] }): { day: number; startTime: Date } {
  const days = Array.from({ length: tripDayCount(trip) }, (_, i) => i + 1).sort(
    (a, b) => stopsOnDay(stops, a).length - stopsOnDay(stops, b).length || a - b,
  );
  for (const day of days) {
    const planned = stopsOnDay(stops, day);
    // Fill gaps first, then after the last stop, then before the first.
    const starts = planned.length
      ? [...planned.map((s) => slotFor(trip, stops, day, s, VISIT_MINUTES, place)), slotFor(trip, stops, day, "start", VISIT_MINUTES, place)]
      : ["11:00", "13:00", "18:00"].map((t) => atTime(trip, day, t));
    const fits = starts.find((start) => {
      const end = start.getTime() + VISIT_MINUTES * MINUTE;
      const next = planned.find((s) => s.endTime > start);
      return (
        start >= atTime(trip, day, "10:00") &&
        end <= atTime(trip, day, "22:00").getTime() &&
        (!next || end + minutesApart(place, next) * MINUTE <= next.startTime.getTime()) &&
        usuallyOpen(place, start, VISIT_MINUTES)
      );
    });
    if (fits) return { day, startTime: fits };
  }
  return { day: days[0], startTime: slotFor(trip, stops, days[0], "end", VISIT_MINUTES, place) };
}

/** "a", "a and b", "a, b and c". */
export const inWords = (items: string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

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

/** Leaves out open votes about a connection the plan no longer has, because a stop was removed, moved or swapped. */
export function livePolls(polls: TripPoll[], stops: TripStop[]): TripPoll[] {
  return polls.filter((poll) => {
    if (poll.status !== "open" || poll.relatedStopIds?.length !== 2) return true;
    const [from, to] = poll.relatedStopIds.map((id) => stops.find((s) => s.id === id));
    if (!from || !to || from.day !== to.day) return false;
    const between = stops.some((s) => s.day === from.day && s.id !== to.id && s.startTime > from.startTime && s.startTime < to.startTime);
    const replaced = [from, to].some((s) => s.swappedAt && poll.createdAt && s.swappedAt > poll.createdAt);
    return from.startTime < to.startTime && !between && !replaced;
  });
}
