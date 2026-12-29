import { calendarParts, atLocalTime } from "../../utils/dateTime";
/**
 * Deterministic mock sunset provider — docs/SPEC.md Section 13.3.
 *
 * Never calls a live API (sunrise-sunset.org is explicitly a "real
 * provider, stretch only" per SPEC.md Section 6/27 — this mock is what
 * demo mode and USE_MOCK_PROVIDERS=true always use). Approximates NYC-area
 * sunset time with a simple deterministic sinusoidal model of day-of-year
 * (sunset is latest around the June solstice, earliest around the December
 * solstice), with a mild latitude adjustment for how wide that swing is.
 * This is intentionally a rough estimate, not real astronomical
 * calculation — it's honest about being a "mock" the same way
 * MockRoutingProvider/MockPlacesProvider are, and is only ever used to
 * decide whether a *suggestion* is worth surfacing, never to state a fact
 * to the user as precise (the UI never claims an exact-to-the-minute
 * sunset time is authoritative).
 */
import type { SunsetProvider } from "./sunsetProvider";

function getDayOfYear(date: Date, timeZone?: string): number {
  const p = calendarParts(date, timeZone);
  return Math.floor((Date.UTC(p.year, p.month - 1, p.day) - Date.UTC(p.year, 0, 1)) / 86400000) + 1;
}

/**
 * Decimal-hour local sunset estimate, e.g. 18.5 => 6:30pm.
 *
 * A plain cosine-of-day-of-year curve (the astronomically "correct" shape
 * comes from the arccos of a declination-vs-latitude hour angle, which
 * warps fastest near the equinoxes) systematically lags real NYC sunset
 * times by ~20-30 minutes in autumn if centered exactly on the summer
 * solstice. Since this is a Northern-Hemisphere/NYC-focused mock, not a
 * general solar-position calculator, the midpoint/phase below are tuned
 * against real published NYC sunset times at a few reference dates
 * (~20:31 June 21, ~18:07 Oct 18, ~16:32 Dec 21) rather than derived from
 * first principles — still fully deterministic, still zero network calls.
 */
function estimateSunsetHour(dayOfYear: number, lat: number): number {
  // Amplitude of the seasonal swing grows mildly with distance from the
  // equator — NYC (~lat 40.7) swings roughly +/-2 hours across the year.
  const amplitudeHours = 1.325 + Math.min(15, Math.max(0, Math.abs(lat) - 25)) * 0.045;
  return 18.7 + amplitudeHours * Math.cos((2 * Math.PI * (dayOfYear - 182)) / 365);
}

export class MockSunsetProvider implements SunsetProvider {
  async getSunset(lat: number, _lng: number, date: Date, timeZone?: string): Promise<Date | null> {
    const dayOfYear = getDayOfYear(date, timeZone);
    const sunsetHourDecimal = estimateSunsetHour(dayOfYear, lat);
    const hours = Math.floor(sunsetHourDecimal);
    const minutes = Math.round((sunsetHourDecimal - hours) * 60);
    return atLocalTime(date, hours, minutes, timeZone);
  }
}

export const mockSunsetProvider = new MockSunsetProvider();
