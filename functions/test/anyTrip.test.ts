/** Hundreds of random trips and groups: whatever is offered must fit the rules and the schedule. */
import { expect, it } from "vitest";
import { classifyConflict } from "../src/services/analysis/conflictAnalysis";
import { scoreGapFill } from "../src/services/analysis/gapFillScoring";
import { isRuledOut, slotInGap } from "../src/services/analysis/placeFit";
import { mockPlacesProvider } from "../src/services/places/mockPlacesProvider";
import { estimateRoute } from "../src/services/routing/routeModel";
import type { TripPreference } from "../src/types/tripTypes";

function random(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const CITIES = [[40.72, -73.99], [38.72, -9.14], [35.68, 139.69], [-33.87, 151.21]];
const RULES = ["vegetarian", "vegan", "no_nightlife", "limited_walking", "avoid_museum", "avoid_food", "avoid_shopping", "avoid_outdoors", "avoid_local_markets"];
const LIKES = ["food", "museum", "outdoors", "nightlife", "shopping", "scenic", "local_markets", "sightseeing"];

it("never breaks a rule, the budget or the schedule", async () => {
  let offers = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const r = random(seed), pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
    const [lat, lng] = pick(CITIES), near = () => ({ lat: lat + (r() - 0.5) * 0.05, lng: lng + (r() - 0.5) * 0.05 });
    const endTime = new Date(2027, Math.floor(r() * 12), 10, 8 + Math.floor(r() * 12), Math.floor(r() * 12) * 5);
    const startTime = new Date(endTime.getTime() + (60 + r() * 300) * 60000);
    const prev = { ...near(), endTime, category: pick(["meal", "activity", "museum", "outdoor"]) };
    const next = { ...near(), startTime, category: pick(["meal", "activity", "museum", "outdoor"]) };
    const prefs = [...RULES.filter(() => r() < 0.2).map((value) => ({ value, category: "constraint" })), ...LIKES.filter(() => r() < 0.3).map((value) => ({ value, category: "interest" }))]
      .map((p) => ({ ...p, label: p.value, strength: 1, status: "confirmed" })) as TripPreference[];
    const limited = prefs.some((p) => p.value === "limited_walking");
    const travel = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
      const walk = estimateRoute({ origin: a, destination: b, mode: "walk" }).durationMinutes;
      return walk <= (limited ? 15 : 30) ? walk : estimateRoute({ origin: a, destination: b, mode: "transit" }).durationMinutes;
    };
    const spareMinutes = (startTime.getTime() - endTime.getTime()) / 60000 - travel(prev, next) - 10;
    if (spareMinutes < 45) continue;
    const budgetPerPerson = r() < 0.3 ? null : Math.floor(r() * 60);
    for (const c of await scoreGapFill({ prev, next, spareMinutes, confirmedPreferences: prefs, budgetPerPerson }, { places: mockPlacesProvider, routing: { getTravelTime: async (q) => estimateRoute(q) } })) {
      offers++;
      const slot = slotInGap({ ...c, prevEnd: endTime, nextStart: startTime, bufferMinutes: 10 });
      const gap = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60000);
      const context = `seed ${seed}: ${c.name}`;
      expect(classifyConflict(travel(prev, c), gap(endTime, slot.startTime), 10), context).toBeNull();
      expect(classifyConflict(travel(c, next), gap(slot.endTime, startTime), 10), context).toBeNull();
      expect(gap(slot.startTime, slot.endTime), context).toBeGreaterThanOrEqual(25);
      if (budgetPerPerson != null) expect(c.costPerPerson ?? 0, context).toBeLessThanOrEqual(budgetPerPerson);
      const real = await mockPlacesProvider.getPlace(c.placeId);
      expect(isRuledOut(real ?? { name: c.name, categories: [c.category] }, prefs), context).toBe(false);
      if (limited) expect(c.walkMinutes, context).toBeLessThanOrEqual(15);
      expect(c.reasons.length, context).toBeGreaterThan(0);
    }
  }
  expect(offers).toBeGreaterThan(500);
});
