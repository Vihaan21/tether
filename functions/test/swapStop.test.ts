/** Swapping one stop: random plans, and every option has to fit where the old stop was. */
import { describe, expect, it } from "vitest";
import { draftPlans } from "../src/services/analysis/draftPlan";
import { isRuledOut, likelyOpen } from "../src/services/analysis/placeFit";
import { bestSaving, swapFields, swapOptions, type SwapInput } from "../src/services/analysis/swapStop";
import { mockPlacesProvider } from "../src/services/places/mockPlacesProvider";
import { estimateRoute } from "../src/services/routing/routeModel";
import type { TripPreference, TripStop } from "../src/types/tripTypes";

const at = (day: number, minute: number) => new Date(2027, 5, 10 + day, 0, minute);
const pref = (category: string, value: string) => ({ category, value, label: value, strength: 1, status: "confirmed" }) as TripPreference;
const NYC = { lat: 40.7128, lng: -74.006 };
const everywhere = () => mockPlacesProvider.searchCandidates({ center: NYC, categories: [], radiusMeters: 9000, hardConstraints: [] });

async function drafted(preferences: TripPreference[] = [], budget: number | null = null): Promise<SwapInput> {
  const candidates = await everywhere();
  const [best] = draftPlans({ days: [1, 2], at, candidates, preferences: [], budget: null, pace: "balanced" });
  const stops = best.stops.map((s, i) => ({ ...s, id: `s${i}`, status: "proposed", transportFromPrevious: null }) as unknown as TripStop);
  return { stops, candidates, preferences, budget };
}

describe("swapping a stop", () => {
  it("only offers places that are open, allowed, reachable and new", async () => {
    let offered = 0;
    for (const rules of [[], ["vegetarian"], ["limited_walking"], ["avoid_museum", "no_nightlife"], ["vegan", "avoid_shopping"]]) {
      const input = await drafted(rules.map((r) => pref("constraint", r)));
      for (const stop of input.stops) {
        const day = input.stops.filter((s) => s.day === stop.day).sort((a, b) => +a.startTime - +b.startTime);
        const i = day.indexOf(stop);
        const options = swapOptions(stop, input);
        expect(options.length).toBeLessThanOrEqual(3);
        for (const o of options) {
          offered++;
          const label = `${rules} ${stop.name} -> ${o.name}`;
          const place = input.candidates.find((c) => c.placeId === o.placeId)!;
          expect(isRuledOut(place, input.preferences), label).toBe(false);
          expect(likelyOpen(place, stop.startTime, (+stop.endTime - +stop.startTime) / 60000), label).toBe(true);
          expect(input.stops.map((s) => s.placeId), label).not.toContain(o.placeId);
          expect(stop.category === "meal", label).toBe(o.category === "meal");
          const fits = (a: { lat: number; lng: number }, b: { lat: number; lng: number }, minutes: number) =>
            Math.min(...(["walk", "transit"] as const).map((mode) => estimateRoute({ origin: a, destination: b, mode }).durationMinutes)) + 10 <= minutes;
          if (day[i - 1]) expect(fits(day[i - 1], o, (+stop.startTime - +day[i - 1].endTime) / 60000), label).toBe(true);
          if (day[i + 1]) expect(fits(o, day[i + 1], (+day[i + 1].startTime - +stop.endTime) / 60000), label).toBe(true);
        }
      }
    }
    expect(offered).toBeGreaterThan(40);
  });

  it("doesn't bring back a place somebody removed", async () => {
    const input = await drafted();
    const stop = input.stops.find((s) => swapOptions(s, input).length > 0)!;
    const first = swapOptions(stop, input)[0];
    const removed = { ...stop, id: "gone", placeId: first.placeId, status: "rejected" } as TripStop;
    expect(swapOptions(stop, { ...input, stops: [...input.stops, removed] }).map((o) => o.placeId)).not.toContain(first.placeId);
  });

  it("finds a saving that really lowers the total, and stops when there's none left", async () => {
    const input = await drafted([], 40);
    const total = () => input.stops.reduce((sum, s) => sum + (s.estimatedCostPerPerson ?? 0), 0);
    let swaps = 0;
    for (let found = bestSaving(input, 50); found; found = bestSaving(input, 50)) {
      const before = total();
      Object.assign(found.stop, swapFields(found.option));
      expect(total()).toBeLessThan(before);
      expect(++swaps).toBeLessThan(20);
    }
    expect(swaps).toBeGreaterThan(0);
  });
});

describe("sample places outside New York", () => {
  it("stay where they are, wherever the search starts", async () => {
    const lisbon = { lat: 38.7223, lng: -9.1393 };
    const search = (center: { lat: number; lng: number }, radiusMeters: number, categories: string[] = []) =>
      mockPlacesProvider.searchCandidates({ center, anchor: lisbon, categories, radiusMeters, hardConstraints: [] });
    const city = new Map((await search(lisbon, 6000)).map((p) => [p.name, p]));
    for (const near of [lisbon, { lat: 38.73, lng: -9.15 }, { lat: 38.71, lng: -9.13 }]) {
      const found = await search(near, 3000, ["food", "shopping"]);
      expect(found.length).toBeGreaterThan(3);
      for (const p of found) expect(p).toEqual(city.get(p.name));
      for (const kind of ["market", "nightlife", "scenic"]) for (const p of await search(near, 500, [kind])) expect(p).toEqual(city.get(p.name));
    }
  });
});
