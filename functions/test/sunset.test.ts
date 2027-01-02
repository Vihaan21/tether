import { expect, it } from "vitest";
import { sunsetMinute } from "../src/services/sunset/mockSunsetProvider";
// Published sunset times, local clock.
it.each([
  ["New York, June", 40.71, -74.01, "2026-06-21", "America/New_York", "20:31"],
  ["New York, December", 40.71, -74.01, "2026-12-21", "America/New_York", "16:32"],
  ["Sydney, December", -33.87, 151.21, "2026-12-21", "Australia/Sydney", "20:06"],
  ["Lisbon, June", 38.72, -9.14, "2026-06-21", "Europe/Lisbon", "21:05"],
  ["Tokyo, December", 35.68, 139.69, "2026-12-21", "Asia/Tokyo", "16:32"],
])("%s", (_name, lat, lng, day, zone, expected) => {
  const [h, m] = expected.split(":").map(Number);
  expect(Math.abs(sunsetMinute(lat, lng, new Date(`${day}T06:00:00Z`), zone)! - (h * 60 + m))).toBeLessThanOrEqual(5);
});
it("knows the sun doesn't set in an Arctic summer", () => {
  expect(sunsetMinute(69.65, 18.96, new Date("2026-06-21T12:00:00Z"), "Europe/Oslo")).toBeNull();
});
