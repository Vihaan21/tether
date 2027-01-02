/**
 * Sunset from the standard solar position formulas — docs/SPEC.md Section 13.3.
 * Plain arithmetic, so there is no API to fail. Good to a few minutes, which is
 * plenty for "worth a stop before dinner" and "will this park be dark".
 */
import { atLocalTime, calendarParts, DEFAULT_TIME_ZONE } from "../../utils/dateTime";
import type { SunsetProvider } from "./sunsetProvider";

const RAD = Math.PI / 180;

/** Minutes after local midnight, or null where the sun doesn't set (or rise) that day. */
export function sunsetMinute(lat: number, lng: number, date: Date, timeZone?: string): number | null {
  const { year, month, day } = calendarParts(date, timeZone);
  const midnight = Date.UTC(year, month - 1, day);
  const dayOfYear = (midnight - Date.UTC(year, 0, 1)) / 86400000 + 1;
  const b = ((2 * Math.PI) / 365) * (dayOfYear - 81);
  const equationOfTime = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const declination = 23.45 * RAD * Math.sin(b);
  const cosHourAngle =
    (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(declination)) / (Math.cos(lat * RAD) * Math.cos(declination));
  if (Math.abs(cosHourAngle) > 1) return null;
  const utcMinute = 720 - 4 * lng - equationOfTime + (4 * Math.acos(cosHourAngle)) / RAD;

  // The New York demo keeps its times in the viewer's own clock, so without a zone read the clock as New York's.
  const evening = new Date(midnight + utcMinute * 60000);
  const p = calendarParts(evening, timeZone ?? DEFAULT_TIME_ZONE);
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - midnight) / 60000;
}

export class MockSunsetProvider implements SunsetProvider {
  async getSunset(lat: number, lng: number, date: Date, timeZone?: string): Promise<Date | null> {
    const minute = sunsetMinute(lat, lng, date, timeZone);
    return minute == null ? null : atLocalTime(date, Math.floor(minute / 60), minute % 60, timeZone);
  }
}

export const mockSunsetProvider = new MockSunsetProvider();
