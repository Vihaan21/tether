import { calendarParts } from "../../functions/src/utils/dateTime";

/**
 * Trip times are stored as real instants but mean the clock at the
 * destination: "dinner at 7" in Lisbon is 7 for everyone, wherever they are
 * reading from. These convert at the edge, so all UI code can use plain local
 * Date fields. Trips without a time zone (the demo) are already local.
 * Limit: a time inside the hour the viewer's own clocks skip in spring (2 to 3
 * am, one night a year) shows an hour late, because a local Date can't hold it.
 */
export function toWallClock(instant: Date, timeZone?: string): Date {
  if (!timeZone) return instant;
  const p = calendarParts(instant, timeZone);
  return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

export function fromWallClock(local: Date, timeZone?: string): Date {
  if (!timeZone) return local;
  const asUtc = (y: number, mo: number, d: number, h: number, mi: number, s: number) => Date.UTC(y, mo, d, h, mi, s);
  const target = asUtc(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes(), local.getSeconds());
  let instant = target;
  // Two passes settle any offset, including across a clock change.
  for (let i = 0; i < 3; i++) {
    const p = calendarParts(new Date(instant), timeZone);
    instant += target - asUtc(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return new Date(instant);
}
