/** Drafted plans: hundreds of random groups, every hard rule checked on every stop. */
import { describe, expect, it } from "vitest";
import { classifyConflict } from "../src/services/analysis/conflictAnalysis";
import { draftPlans, unmetWishes, type DraftInput } from "../src/services/analysis/draftPlan";
import { isRuledOut, likelyOpen } from "../src/services/analysis/placeFit";
import { mockPlacesProvider } from "../src/services/places/mockPlacesProvider";
import { estimateRoute } from "../src/services/routing/routeModel";
import type { TripPreference } from "../src/types/tripTypes";

const at = (day: number, minute: number) => new Date(2027, 5, 10 + day, 0, minute);
const pref = (category: string, value: string | number) => ({ category, value, label: String(value), strength: 1, status: "confirmed" }) as TripPreference;
const NYC = { lat: 40.7128, lng: -74.006 };
const search = (center: { lat: number; lng: number }) => mockPlacesProvider.searchCandidates({ center, categories: [], radiusMeters: 7000, hardConstraints: [] });
const plan = async (input: Partial<DraftInput>, center = NYC) =>
  draftPlans({ days: [1, 2], at, candidates: await search(center), preferences: [], budget: null, pace: "balanced", ...input });

function random(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

describe("drafting a trip", () => {
  it("never breaks a rule, the budget or the clock", async () => {
    const cities = [NYC, { lat: 38.72, lng: -9.14 }, { lat: 35.68, lng: 139.69 }, { lat: -33.87, lng: 151.21 }];
    const rules = ["vegetarian", "vegan", "no_nightlife", "limited_walking", "no_early_mornings", "avoid_museum", "avoid_food", "avoid_shopping", "avoid_outdoors"];
    const likes = ["food", "museum", "outdoors", "nightlife", "shopping", "scenic", "local_markets", "sightseeing"];
    let checked = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const r = random(seed), pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
      const center = pick(cities);
      const preferences = [...rules.filter(() => r() < 0.2).map((v) => pref("constraint", v)), ...likes.filter(() => r() < 0.3).map((v) => pref("interest", v))];
      const has = (v: string) => preferences.some((p) => p.value === v);
      const budget = r() < 0.3 ? null : 25 + Math.floor(r() * 120);
      const days = r() < 0.5 ? [1, 2] : [2];
      const candidates = await search(center);
      const drafts = draftPlans({ days, at, candidates, preferences, budget, pace: pick(["relaxed", "balanced", "packed"]), excludePlaceIds: [candidates[0].placeId] });
      expect(drafts.length).toBeLessThanOrEqual(3);
      for (const draft of drafts) {
        const ids = draft.stops.map((s) => s.placeId);
        expect(new Set(ids).size, `seed ${seed}`).toBe(ids.length);
        expect(ids).not.toContain(candidates[0].placeId);
        for (const day of days) {
          const list = draft.stops.filter((s) => s.day === day);
          let spent = 0;
          list.forEach((s, i) => {
            checked++;
            const context = `seed ${seed} ${draft.style}: ${s.name}`;
            const place = candidates.find((c) => c.placeId === s.placeId)!;
            const minutes = (s.endTime.getTime() - s.startTime.getTime()) / 60000;
            expect(isRuledOut(place, preferences), context).toBe(false);
            expect(likelyOpen(place, s.startTime, minutes), context).toBe(true);
            expect(minutes, context).toBeGreaterThanOrEqual(45);
            expect(s.reasons.length, context).toBeGreaterThan(0);
            if (has("no_early_mornings")) expect(s.startTime.getHours(), context).toBeGreaterThanOrEqual(10);
            spent += s.estimatedCostPerPerson ?? 0;
            if (i === 0) return;
            const route = (mode: "walk" | "transit") => estimateRoute({ origin: list[i - 1], destination: s, mode });
            const leg = route("walk").durationMinutes <= (has("limited_walking") ? 15 : 30) ? route("walk") : route("transit");
            spent += leg.estimatedCostPerPerson ?? 0;
            expect(classifyConflict(leg.durationMinutes, (s.startTime.getTime() - list[i - 1].endTime.getTime()) / 60000, 10), context).toBeNull();
          });
          if (budget != null) expect(spent, `seed ${seed}`).toBeLessThanOrEqual(budget + 0.01);
        }
      }
    }
    expect(checked).toBeGreaterThan(800);
  }, 60000);

  it("feeds people twice a day and never puts two meals together", async () => {
    const [best] = await plan({});
    for (const day of [1, 2]) {
      const meals = best.stops.filter((s) => s.day === day && s.category === "meal");
      expect(meals).toHaveLength(2);
      expect(meals[1].startTime.getTime() - meals[0].endTime.getTime()).toBeGreaterThan(3 * 3600000);
    }
  });

  it("covers every wish when the budget allows", async () => {
    const preferences = ["museum", "shopping", "nightlife", "outdoors", "food"].map((v) => pref("interest", v));
    const [best] = await plan({ preferences, budget: 120 });
    expect(best.missing).toEqual([]);
  });

  it("says what it couldn't fit", async () => {
    const [best] = await plan({ preferences: [pref("interest", "nightlife"), pref("constraint", "no_nightlife")] });
    expect(best.missing).toEqual(["nightlife"]);
  });

  it("only offers alternatives that are really cheaper or closer, and says the catch", async () => {
    const [best, ...others] = await plan({ preferences: [pref("interest", "food"), pref("interest", "museum")] });
    expect(best.tradeoff).toBe("");
    expect(others.length).toBeGreaterThan(0);
    for (const d of others) {
      if (d.style === "cheapest") expect(d.costPerPerson).toBeLessThan(best.costPerPerson);
      if (d.style === "closest") expect(d.travelMinutes).toBeLessThan(best.travelMinutes);
      expect(d.tradeoff).toMatch(/^(Saves|Cuts) .+, but .+\.$/);
    }
  });

  it("fits more into a packed day than a relaxed one", async () => {
    const count = async (pace: "relaxed" | "packed") => (await plan({ pace, days: [1] }))[0].stops.length;
    expect(await count("packed")).toBeGreaterThan(await count("relaxed"));
  });

  it("gives the same answer every time, and stays quick for a two-week trip", async () => {
    const days = Array.from({ length: 14 }, (_, i) => i + 1);
    const started = Date.now();
    const first = await plan({ days });
    expect(Date.now() - started).toBeLessThan(6000);
    expect(await plan({ days })).toEqual(first);
  }, 20000);

  it("knows which wishes a plan leaves out", () => {
    const stop = { category: "activity" as const, name: "Domino Park", status: "confirmed" as const, kinds: ["outdoor", "scenic"] };
    const wishes = [pref("interest", "scenic"), pref("interest", "museum"), pref("interest", "museum")];
    expect(unmetWishes([stop], wishes).map((w) => w.value)).toEqual(["museum"]);
    expect(unmetWishes([{ ...stop, status: "rejected" }], wishes).map((w) => w.value)).toEqual(["scenic", "museum"]);
  });
});
