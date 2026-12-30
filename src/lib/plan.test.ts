import { describe, expect, it } from "vitest";
import { likelyOpen } from "../../functions/src/services/analysis/placeFit";
import { mockPlacesProvider } from "../../functions/src/services/places/mockPlacesProvider";
import { estimateRoute } from "../../functions/src/services/routing/routeModel";
import { buildDemoBundle } from "../../functions/src/seed/fixtures";
import { buildCalendar } from "./calendar";
import { formatDateRange, formatDuration, toDateInput } from "./format";
import { bestSlot, livePolls, slotFor, stopsOnDay, toHhMm, tripDayCount } from "./plan";
import { itineraryText, mapLink } from "./share";
import { parseTripCode } from "./tripId";
import { fromWallClock, toWallClock } from "./wallClock";

const { trip, stops, polls } = buildDemoBundle(new Date("2026-12-29T12:00:00"), "demo");

describe("plan helpers", () => {
  it("counts days inclusively and sorts each day", () => {
    expect(tripDayCount(trip)).toBe(2);
    const times = stopsOnDay(stops, 1).map((s) => s.startTime.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("drops a stop shortly after the one it was dropped on", () => {
    const [first] = stopsOnDay(stops, 1);
    const slot = slotFor(trip, stops, 1, first);
    expect(slot.getTime() - first.endTime.getTime()).toBeGreaterThanOrEqual(15 * 60000);
    expect(slot.getMinutes() % 5).toBe(0);
  });

  it("drops a vote about a ride the plan no longer needs", () => {
    const change = (id: string, patch: object) => stops.map((s) => (s.id === id ? { ...s, ...patch } : s));
    expect(livePolls(polls, stops)).toHaveLength(1);
    expect(livePolls(polls, stops.filter((s) => s.id !== "stop-dinner-dumbo"))).toEqual([]);
    expect(livePolls(polls, change("stop-dinner-dumbo", { day: 2 }))).toEqual([]);
    expect(livePolls(polls, change("stop-dinner-dumbo", { swappedAt: new Date(polls[0].createdAt.getTime() + 1) }))).toEqual([]);
    // Settled votes stay as a record.
    expect(livePolls([{ ...polls[0], status: "resolved" }], [])).toHaveLength(1);
  });

  it("starts an empty day late in the morning", () => {
    expect(toHhMm(slotFor(trip, [], 2, "end"))).toBe("11:00");
  });

  it("proposes times that are open, reachable and clear of other stops", async () => {
    const places = await mockPlacesProvider.searchCandidates({ center: { lat: 40.7128, lng: -74.006 }, categories: [], radiusMeters: 7000, hardConstraints: [] });
    expect(places.length).toBeGreaterThan(10);
    for (const p of places) {
      const { day, startTime } = bestSlot(trip, stops, { ...p, category: p.categories[0] });
      const end = startTime.getTime() + 75 * 60000;
      expect(likelyOpen(p, startTime, 60), `${p.name} at ${toHhMm(startTime)}`).toBe(true);
      for (const s of stopsOnDay(stops, day)) {
        const quickest = Math.min(...(["walk", "transit"] as const).map((mode) => estimateRoute({ origin: s, destination: p, mode }).durationMinutes));
        const spare = s.startTime.getTime() >= end ? s.startTime.getTime() - end : startTime.getTime() - s.endTime.getTime();
        expect(spare / 60000, `${p.name} next to ${s.name}`).toBeGreaterThanOrEqual(quickest + 10);
      }
    }
  });
});

describe("formatting", () => {
  it("reads naturally", () => {
    expect(formatDuration(209)).toBe("3 hr 29 min");
    expect(formatDuration(60)).toBe("1 hr");
    expect(formatDateRange(new Date(2027, 0, 2), new Date(2027, 0, 3))).toBe("Jan 2 to 3");
    expect(formatDateRange(new Date(2027, 0, 30), new Date(2027, 1, 1))).toBe("Jan 30 to Feb 1");
  });

  it("keeps the local date late in the evening", () => {
    expect(toDateInput(new Date(2027, 0, 2, 23, 30))).toBe("2027-01-02");
  });

  it("accepts an invite link or a bare code", () => {
    expect(parseTripCode("https://tether.example/trip/abc123?x=1")).toBe(parseTripCode("abc123"));
  });
});

describe("destination clock", () => {
  it("keeps 7pm as 7pm in the trip's zone, through a clock change", () => {
    for (const day of [new Date(2027, 0, 2, 19, 0), new Date(2027, 2, 28, 19, 0), new Date(2027, 6, 2, 19, 0)]) {
      for (const zone of ["Europe/Lisbon", "Asia/Tokyo", "America/Los_Angeles"]) {
        expect(toWallClock(fromWallClock(day, zone), zone)).toEqual(day);
      }
    }
    expect(fromWallClock(new Date(2027, 0, 2, 19, 0), "Asia/Tokyo").toISOString()).toBe("2027-01-02T10:00:00.000Z");
  });
});

describe("calendar export", () => {
  it("writes one escaped event per stop", () => {
    const text = buildCalendar(trip, [{ ...stops[0], name: "Lunch, then coffee; maybe" }]);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(text).toContain("SUMMARY:Lunch\\, then coffee\\; maybe\r\n");
    expect(text).toMatch(/DTSTART:\d{8}T113000\r\n/);
  });
});

describe("sharing the plan", () => {
  it("reads like something you'd paste in a group chat", () => {
    const text = itineraryText(trip, stopsOnDay(stops, 1));
    expect(text).toContain("NYC Weekend: New York City, NY");
    expect(text).toContain("11:30 AM  Chelsea Market ($18)");
    expect(text).toContain("1:10 PM  The High Line (8 min walk, Free)");
    expect(text).not.toMatch(/undefined|null|NaN/);
  });

  it("links to directions the way the plan travels", () => {
    const [first, second] = stopsOnDay(stops, 1);
    expect(mapLink(first)).toContain("/maps/search/");
    expect(mapLink(second, first)).toContain("travelmode=walking");
    expect(mapLink(second, first)).toContain(`destination=${second.lat}%2C${second.lng}`);
  });
});
