/**
 * Are the recommendations any good? Each case is a group a person could
 * describe, and checks the pick a sensible friend would make for them.
 */
import { describe, expect, it } from "vitest";
import { scoreGapFill, type GapFillInput } from "../src/services/analysis/gapFillScoring";
import { rankSuggestionCandidates } from "../src/services/analysis/suggestionScoring";
import { mockPlacesProvider } from "../src/services/places/mockPlacesProvider";
import { estimateRoute } from "../src/services/routing/routeModel";
import type { PlaceCandidate } from "../src/services/places/placesProvider";
import type { TripPreference } from "../src/types/tripTypes";

const pref = (value: string, category = "interest", strength = 1) =>
  ({ value, category, strength, label: value, status: "confirmed" }) as TripPreference;
const constraint = (value: string) => pref(value, "constraint");
const place = (placeId: string, categories: string[], extra: Partial<PlaceCandidate> = {}): PlaceCandidate => ({
  placeId, name: placeId, categories, lat: 40.73, lng: -73.99, rating: 4.6, reviewCount: 5000, estimatedCostPerPerson: 10, ...extra,
});
const at = (hour: number, minute = 0) => new Date(2026, 6, 11, hour, minute);
const spot = { lat: 40.73, lng: -73.99 };

function fill(options: {
  from?: number; to?: number; prefs?: TripPreference[]; budget?: number | null; places?: PlaceCandidate[];
  before?: string; after?: string; prevAt?: { lat: number; lng: number }; nextAt?: { lat: number; lng: number };
}) {
  const from = options.from ?? 14, to = options.to ?? 18;
  return scoreGapFill(
    {
      prev: { ...(options.prevAt ?? spot), endTime: at(from), category: options.before ?? "activity" },
      next: { ...(options.nextAt ?? spot), startTime: at(to), category: options.after ?? "activity" },
      spareMinutes: (to - from) * 60 - 20,
      confirmedPreferences: options.prefs ?? [],
      budgetPerPerson: options.budget === undefined ? 100 : options.budget,
    } as GapFillInput,
    {
      places: options.places ? { searchCandidates: async () => options.places!, getPlace: async () => null } : mockPlacesProvider,
      routing: { getTravelTime: async (r) => estimateRoute(r) },
    },
  );
}
const suggest = (candidates: PlaceCandidate[], prefs: TripPreference[], limit = 6, budget: number | null = 100) =>
  rankSuggestionCandidates({ candidates, existingPlaceIds: [], confirmedPreferences: prefs, budgetPerPerson: budget, limit }).map((r) => r.candidate);

describe("filling a gap", () => {
  it("picks what the group likes over a slightly better rated place they never asked for", async () => {
    const places = [place("museum", ["museum", "activity"], { rating: 4.5 }), place("shop", ["shopping"], { rating: 4.7 })];
    expect((await fill({ places, prefs: [pref("museum", "interest", 0.6)] }))[0].placeId).toBe("museum");
    expect((await fill({ places, prefs: [pref("shopping", "interest", 0.6)] }))[0].placeId).toBe("shop");
  });

  it.each([["outdoors", "park"], ["cafes_desserts", "cafe"], ["sightseeing", "museum"], ["local_markets", "market"], ["shopping", "shop"]])(
    "understands the onboarding answer %s", async (answer, expected) => {
      const places = [place("park", ["outdoor", "scenic"]), place("cafe", ["food"]), place("museum", ["museum", "activity"]), place("market", ["market"]), place("shop", ["shopping"])];
      const [best] = await fill({ places, prefs: [pref(answer)] });
      expect(best.placeId).toBe(expected);
      expect(best.reasons.join(" ")).toMatch(/asked for/i);
    });

  it("doesn't suggest eating straight after lunch or right before dinner", async () => {
    const places = [place("ramen", ["food"], { rating: 5 }), place("park", ["outdoor"], { rating: 4 })];
    expect((await fill({ places, before: "meal", prefs: [pref("food")] })).map((r) => r.placeId)).toEqual(["park"]);
    expect((await fill({ places, after: "meal", prefs: [pref("food")] })).map((r) => r.placeId)).toEqual(["park"]);
  });

  it("suggests lunch when the gap covers lunchtime and nothing nearby in the plan does", async () => {
    const places = [place("cafe", ["food"], { rating: 4.5 }), place("shop", ["shopping"], { rating: 4.6 })];
    expect((await fill({ places, from: 12, to: 15 }))[0].placeId).toBe("cafe");
  });

  it("never sends a vegetarian group to a meat place, but keeps places that serve them", async () => {
    const names = (await fill({ from: 12, to: 17, prefs: [constraint("vegetarian"), pref("food")] })).map((r) => r.name);
    expect(names).not.toContain("Katz's Delicatessen");
    const known = [place("no", ["food"], { servesVegetarianFood: false }), place("yes", ["food"], { servesVegetarianFood: true })];
    expect((await fill({ places: known, prefs: [constraint("vegan")] })).map((r) => r.placeId)).toEqual(["yes"]);
  });

  it("reminds people about allergies it can't check", async () => {
    const [best] = await fill({ places: [place("cafe", ["food"])], prefs: [constraint("no_shellfish")] });
    expect(best.reasons).toContain("Check they do shellfish-free");
  });

  it("respects things the group ruled out", async () => {
    const places = [place("museum", ["museum", "activity"]), place("bar", ["nightlife"]), place("park", ["outdoor"])];
    const ids = (await fill({ places, from: 18, to: 22, prefs: [constraint("avoid_museum"), constraint("no_nightlife")] })).map((r) => r.placeId);
    expect(ids).toEqual(["park"]);
    expect((await fill({ places, prefs: [constraint("avoid_museum")] })).map((r) => r.placeId)).toEqual(["park"]);
  });

  it("keeps limited walkers to short walks", async () => {
    const places = [place("near", ["activity"]), place("far", ["activity"], { rating: 5, lat: 40.746 })];
    const [best] = await fill({ places, prefs: [constraint("limited_walking")] });
    expect(best.placeId).toBe("near");
    for (const r of await fill({ prefs: [constraint("limited_walking")] })) expect(r.walkMinutes).toBeLessThanOrEqual(15);
  });

  it("stays inside what is left of the day's budget and offers free things when it is gone", async () => {
    const results = await fill({ budget: 0 });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => (r.costPerPerson ?? 0) === 0)).toBe(true);
  });

  it("prefers a place on the way to a slightly better one across town", async () => {
    const places = [place("close", ["activity"], { rating: 4.5 }), place("across", ["activity"], { rating: 4.7, lat: 40.752, lng: -73.97 })];
    expect((await fill({ places, from: 11, to: 17 }))[0].placeId).toBe("close");
  });

  it("doesn't suggest a museum or a shop late in the evening", async () => {
    const places = [place("museum", ["museum"]), place("shop", ["shopping"]), place("jazz", ["nightlife"], { rating: 4 })];
    expect((await fill({ places, from: 20, to: 24 })).map((r) => r.placeId)).toEqual(["jazz"]);
  });

  it("offers a park in daylight only", async () => {
    const run = (month: number) => scoreGapFill(
      { prev: { ...spot, endTime: new Date(2026, month, 11, 17, 30) }, next: { ...spot, startTime: new Date(2026, month, 11, 20) }, spareMinutes: 140, confirmedPreferences: [], budgetPerPerson: null },
      { places: { searchCandidates: async () => [place("park", ["outdoor"])], getPlace: async () => null }, routing: { getTravelTime: async (r) => estimateRoute(r) } });
    expect(await run(6)).toHaveLength(1);
    expect(await run(11)).toHaveLength(0);
  });

  it("never claims a meal is missing when the day already has one", async () => {
    const results = await scoreGapFill(
      { prev: { ...spot, endTime: at(13) }, next: { ...spot, startTime: at(17) }, spareMinutes: 220, confirmedPreferences: [], budgetPerPerson: null, dayMeals: [at(11, 30)] },
      { places: { searchCandidates: async () => [place("cafe", ["food"])], getPlace: async () => null }, routing: { getTravelTime: async (r) => estimateRoute(r) } });
    expect(results[0].reasons.join(" ")).not.toMatch(/missing/);
  });

  it("mixes up the day: not a second museum right after the first", async () => {
    const places = [place("museum", ["museum", "activity"]), place("park", ["outdoor"], { rating: 4.5 })];
    expect((await fill({ places, before: "museum" }))[0].placeId).toBe("park");
  });

  it("leaves enough time to get there, stay and get back", async () => {
    for (const hours of [1.5, 2, 3, 5]) {
      for (const r of await fill({ from: 13, to: 13 + hours })) {
        expect(r.visitMinutes).toBeGreaterThanOrEqual(30);
        expect(r.toMinutes + r.visitMinutes + r.fromMinutes + 20).toBeLessThanOrEqual(hours * 60);
      }
    }
  });
});

describe("places nearby", () => {
  const everything = async (center = { lat: 40.7128, lng: -74.006 }) =>
    mockPlacesProvider.searchCandidates({ center, categories: [], radiusMeters: 7000, hardConstraints: [] });

  it("puts the group's interests first", async () => {
    const top = (prefs: TripPreference[]) => everything().then((c) => suggest(c, prefs, 1)[0].categories);
    expect(await top([pref("museum")])).toContain("museum");
    expect(await top([pref("local_cuisine")])).toContain("food");
    expect(await top([pref("outdoors")])).toContain("outdoor");
    expect(await top([pref("shopping")])).toContain("shopping");
  });

  it("offers a mix rather than six of the same thing", async () => {
    const kinds = new Set(suggest(await everything(), [pref("food")]).map((c) => c.categories[0]));
    expect(kinds.size).toBeGreaterThanOrEqual(3);
  });

  it("applies the same rules as gap filling", async () => {
    const list = suggest(await everything(), [constraint("vegetarian"), constraint("no_nightlife"), constraint("avoid_shopping")], 20);
    expect(list.length).toBeGreaterThan(0);
    expect(list.map((c) => c.name)).not.toContain("Katz's Delicatessen");
    expect(list.some((c) => ["nightlife", "shopping"].includes(c.categories[0]))).toBe(false);
  });

  it.each([["Lisbon", 38.72, -9.14], ["Tokyo", 35.68, 139.69], ["Sydney", -33.87, 151.21]])("gives %s a varied, personal list", async (_name, lat, lng) => {
    const list = suggest(await everything({ lat, lng }), [pref("museum")]);
    expect(list[0].categories).toContain("museum");
    expect(new Set(list.map((c) => c.categories[0])).size).toBeGreaterThanOrEqual(3);
    expect(new Set(list.map((c) => c.name)).size).toBe(list.length);
  });
});
