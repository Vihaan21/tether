/**
 * Date/time helpers shared across server-side conflict/gap-fill logic.
 * Owned in practice by the `backend` subagent; scaffolded here for the
 * seed script and initial trigger stubs to share a single implementation.
 */

export function minutesBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / 60000;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000);
}

const asDate = (value: unknown): Date | undefined =>
  value instanceof Date ? value : (value as { toDate?: () => Date } | null)?.toDate?.();

/** Days in a trip, counting both ends. Undefined when the trip has no dates. */
export function tripLength(trip: { startDate?: unknown; endDate?: unknown }): number | undefined {
  const [start, end] = [asDate(trip.startDate), asDate(trip.endDate)];
  return start && end ? Math.max(1, Math.round(minutesBetween(start, end) / 1440) + 1) : undefined;
}

export const DEFAULT_TIME_ZONE = "America/New_York";

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

// Building a formatter is slow and planning asks for the same few zones thousands of times.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let known = formatters.get(timeZone);
  if (!known) {
    known = new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23",
    });
    formatters.set(timeZone, known);
  }
  return known;
}

export function calendarParts(date: Date, timeZone?: string) {
  if (!timeZone) return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds() };
  const parts = formatterFor(timeZone).formatToParts(date);
  const number = (name: string) => Number(parts.find((p) => p.type === name)?.value);
  return { year: number("year"), month: number("month"), day: number("day"), hour: number("hour"), minute: number("minute"), second: number("second") };
}

export function getHour(date: Date, timeZone?: string): number {
  return calendarParts(date, timeZone).hour;
}

export function atLocalTime(date: Date, hour: number, minute = 0, timeZone?: string): Date {
  if (!timeZone) {
    const result = new Date(date);
    result.setHours(hour, minute, 0, 0);
    return result;
  }
  const parts = calendarParts(date, timeZone);
  const target = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute);
  let instant = target;
  for (let i = 0; i < 4; i++) {
    const local = calendarParts(new Date(instant), timeZone);
    const delta = target - Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    instant += delta;
    if (delta === 0) break;
  }
  return new Date(instant);
}
