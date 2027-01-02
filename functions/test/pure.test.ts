import { describe, expect, it, vi } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { builtinModules } from "node:module";
import ts from "typescript";
import { estimateRoute, buildRouteCacheKey } from "../src/services/routing/routeModel";
import { scoreGapFill } from "../src/services/analysis/gapFillScoring";
import { getAdjacentPairs, getAffectedPairs, findStaleConflictIds, findStaleRecommendationIds, onlyTransportChanged } from "../src/services/analysis/planPairs";
import { STANDARD_TRANSPORT_POLL, shouldCreateTransportPoll, resolvePollOutcome, transportModeForOption } from "../src/services/analysis/transportPoll";
import { deriveSearchCategories, mapToStopCategory, rankSuggestionCandidates } from "../src/services/analysis/suggestionScoring";
import { isOpenAt } from "../src/services/places/placeModel";
import { atLocalTime, getHour, isValidTimeZone } from "../src/utils/dateTime";
import { getPreferenceFitScore } from "../src/utils/scoring";
import { MockSunsetProvider } from "../src/services/sunset/mockSunsetProvider";
import type { TripStop, TripConflict, TripRecommendation, TripPreference, TripPoll } from "../src/types/tripTypes";
import type { PlaceCandidate } from "../src/services/places/placesProvider";

const stop = (id: string, day = 1, hour = 10): TripStop => ({ id, placeId: id, day, status: "confirmed", name: id, lat: 0, lng: 0, startTime: new Date(Date.UTC(2026, 11, 28, hour)), endTime: new Date(Date.UTC(2026, 11, 28, hour + 1)) } as TripStop);
const pref = (value: string, category = "interest", status = "confirmed") => ({ value, category, status, strength: 1 } as TripPreference);
const place = (placeId: string, extra: Partial<PlaceCandidate> = {}): PlaceCandidate => ({ placeId, name: placeId, categories: ["food"], lat: 0, lng: 0, rating: 4.5, reviewCount: 1000, estimatedCostPerPerson: 10, ...extra });

describe("route model", () => {
  const request = { origin: { lat: 40.7, lng: -74 }, destination: { lat: 40.8, lng: -74 }, mode: "walk" as const };
  it("buckets the whole minute count in 15 minute intervals", () => {
    const key = (time: string) => buildRouteCacheKey({ ...request, departureTime: new Date(time) });
    expect(key("2026-12-28T10:00:00Z")).toBe(key("2026-12-28T10:14:59Z"));
    expect(key("2026-12-28T10:15:00Z")).not.toBe(key("2026-12-28T10:14:59Z"));
    expect(key("2026-12-28T10:59:00Z")).toContain("-645");
    expect(key("2026-12-28T10:00:00Z")).not.toBe(key("2026-12-29T10:00:00Z"));
  });
  it("estimates synchronously and deterministically across modes", () => {
    expect(estimateRoute(request)).toEqual(estimateRoute(request));
    expect(estimateRoute(request).durationMinutes).toBeGreaterThan(estimateRoute({ ...request, mode: "uber" }).durationMinutes);
    expect(estimateRoute(request).estimatedCostPerPerson).toBe(0);
    expect(estimateRoute(request).provider).toBe("mock");
  });
});

describe("plan adjacency", () => {
  it("sorts all days, excludes rejected stops, and never pairs across days", () => {
    const rejected = { ...stop("x", 1, 11), status: "rejected" as const };
    expect(getAdjacentPairs([stop("d", 2, 13), stop("b", 1, 14), rejected, stop("a"), stop("c", 2, 10)]).map((p) => p.map((s) => s.id))).toEqual([["a", "b"], ["c", "d"]]);
  });
  it("checks new neighbors and the pair left behind after a day move", () => {
    const before = stop("moved", 1, 12);
    const stops = [stop("a"), stop("b", 1, 14), stop("c", 2, 10), stop("moved", 2, 12), stop("d", 2, 14)];
    expect(getAffectedPairs(stops, before, "moved").map(([a,b]) => [a.id,b.id])).toEqual([["a","b"],["c","moved"],["moved","d"]]);
    expect(getAffectedPairs(stops.filter((s) => s.id !== "moved"), stop("moved", 2, 12), "moved").map(([a,b]) => [a.id,b.id])).toEqual([["c","d"]]);
  });
  it("resolves stale conflicts and dismisses only active pair recommendations", () => {
    const stops = [stop("a"), stop("b", 1, 14), stop("moved", 2, 12)];
    const conflicts = [
      { id: "old", affectedStopIds: ["a","moved"], resolved: false },
      { id: "current", affectedStopIds: ["a","b"], resolved: false },
      { id: "resolved", affectedStopIds: ["a","moved"], resolved: true },
    ] as TripConflict[];
    expect(findStaleConflictIds(conflicts, stops)).toEqual(["old"]);
    const recs = [
      { id: "old", relatedStopIds: ["a","moved"], type: "gap_fill", status: "active" },
      { id: "sunset", relatedStopIds: ["b","moved"], type: "sunset", status: "active" },
      { id: "accepted", relatedStopIds: ["a","moved"], type: "gap_fill", status: "accepted" },
      { id: "other", relatedStopIds: ["a","moved"], type: "route_choice", status: "active" },
    ] as TripRecommendation[];
    expect(findStaleRecommendationIds(recs, stops)).toEqual(["old","sunset"]);
  });
  it("ignores derived-leg writes but detects a schedule or plan-version change", () => {
    const before = { day: 1, transportFromPrevious: null, updatedAt: new Date(0) };
    expect(onlyTransportChanged(before, { ...before, transportFromPrevious: { mode: "walk" } })).toBe(true);
    expect(onlyTransportChanged(before, { ...before, day: 2 })).toBe(false);
    expect(onlyTransportChanged(before, { ...before, planVersion: 2 })).toBe(false);
  });
});

describe("gap fill and suggestion scoring", () => {
  it("drops planned and known-closed places before requesting detour routes; preserves attribution", async () => {
    const searchCandidates = vi.fn(async () => [place("planned"), place("closed", { openAtRequestedTime: false }), place("new", { providerAttribution: "Google Places", providerUrl: "https://maps.google.com/example" })]);
    const getTravelTime = vi.fn(async () => ({ durationMinutes: 5, provider: "mock" as const, reliability: "high" as const }));
    const result = await scoreGapFill({ prev: { lat: 0, lng: 0, endTime: new Date(2026, 6, 11, 13) }, next: { lat: 0, lng: 0, startTime: new Date(2026, 6, 11, 15) }, spareMinutes: 90, confirmedPreferences: [], budgetPerPerson: 30, excludePlaceIds: ["planned"] }, { places: { searchCandidates, getPlace: async () => null }, routing: { getTravelTime } });
    expect(result.map((r) => r.placeId)).toEqual(["new"]); expect(getTravelTime).toHaveBeenCalledTimes(3);
    expect(result[0]).toMatchObject({ providerAttribution: "Google Places", providerUrl: "https://maps.google.com/example" });
    expect(result[0].reasons.length).toBeGreaterThanOrEqual(2);
  });
  it("maps categories to valid stop categories and derives search interests", () => {
    expect(mapToStopCategory(["food"])).toBe("meal"); expect(mapToStopCategory(["italian_restaurant"])).toBe("meal");
    expect(mapToStopCategory(["museum"])).toBe("activity"); expect(mapToStopCategory(["untrusted"])).toBe("activity");
    expect(deriveSearchCategories([pref("local_cuisine"), pref("outdoors"), pref("shopping", "interest", "dismissed")])).toEqual(["food", "outdoor", "activity"]);
    expect(deriveSearchCategories([]).length).toBeGreaterThan(1);
  });
  it("deduplicates and ranks a bounded shortlist within budget", () => {
    const ranked = rankSuggestionCandidates({ candidates: [place("planned"), place("low", { rating: 2 }), place("best", { rating: 5 }), place("best"), place("expensive", { estimatedCostPerPerson: 200 })], existingPlaceIds: ["planned"], confirmedPreferences: [pref("food")], budgetPerPerson: 100, limit: 1 });
    expect(ranked.map(({candidate}) => candidate.placeId)).toEqual(["best"]);
  });
});

describe("transport decisions", () => {
  const poll = (extra: Partial<TripPoll> = {}): TripPoll => ({ ...STANDARD_TRANSPORT_POLL, id: "poll", createdAt: new Date(0), ...extra });
  const votes = (...ids: string[]) => ids.map((optionId, i) => ({ uid: String(i), optionId, updatedAt: new Date() }));
  it("requires a real confirmed transport split", () => {
    expect(shouldCreateTransportPoll([pref("ferry", "transport"), pref("cheaper_scenic", "transport")])).toBe(false);
    expect(shouldCreateTransportPoll([pref("ferry", "transport"), pref("uber", "transport", "suggested")])).toBe(false);
    expect(shouldCreateTransportPoll([pref("ferry", "transport"), pref("uber", "transport")])).toBe(true);
  });
  it("waits for votes and resolves a majority", () => {
    expect(resolvePollOutcome({ poll: poll(), votes: votes("opt-uber-xl"), memberCount: 4 }).status).toBe("open");
    expect(resolvePollOutcome({ poll: poll(), votes: votes("opt-uber-xl", "opt-uber-xl", "opt-uber-xl"), memberCount: 4 })).toEqual({ status: "resolved", resolutionOptionId: "opt-uber-xl" });
  });
  it("breaks a full-turnout tie to the unblocked recommendation", () => {
    expect(resolvePollOutcome({ poll: poll(), votes: votes("opt-uber-xl", "opt-ferry-subway"), memberCount: 2 }).resolutionOptionId).toBe("opt-ferry-subway");
  });
  it("does not count invalid, blocked, or duplicate votes toward majority", () => {
    const p = poll({ options: STANDARD_TRANSPORT_POLL.options.map((o) => ({ ...o, isBlocked: o.id === "opt-uber-xl" })) });
    expect(resolvePollOutcome({ poll: p, votes: votes("opt-uber-xl", "unknown"), memberCount: 4 }).status).toBe("open");
    const sameUid = [{ uid: "a", optionId: "opt-uber-xl", updatedAt: new Date() }, { uid: "a", optionId: "opt-ferry-subway", updatedAt: new Date() }];
    expect(resolvePollOutcome({ poll: poll(), votes: sameUid, memberCount: 2 }).status).toBe("open");
  });
  it("expires a deadline tie if the recommendation is blocked", () => {
    const p = poll({ deadline: new Date(0), options: STANDARD_TRANSPORT_POLL.options.map((o) => ({ ...o, isBlocked: o.id === "opt-ferry-subway" })) });
    expect(resolvePollOutcome({ poll: p, votes: votes("opt-uber-xl", "opt-rental-car"), memberCount: 4 })).toEqual({ status: "expired", resolutionOptionId: null });
  });
  it("maps each standard winner to its shared itinerary mode", () => {
    expect(["opt-ferry-subway", "opt-uber-xl", "opt-rental-car", "unknown"].map(transportModeForOption)).toEqual(["ferry", "uber", "rental_car", null]);
  });
});

describe("local time and opening periods", () => {
  it("uses the trip zone for no-early-mornings and keeps runtime-local behavior when omitted", () => {
    const startTime = new Date("2026-12-28T12:00:00Z");
    expect(getHour(startTime, "America/New_York")).toBe(7); expect(getHour(startTime)).toBe(startTime.getHours());
    const input = { categories: [], confirmedPreferences: [pref("no_early_mornings", "constraint")], startTime };
    expect(getPreferenceFitScore({ ...input, timeZone: "America/New_York" })).toBe(20);
    expect(getPreferenceFitScore({ ...input, timeZone: "Europe/Paris" })).toBe(50);
    expect(isValidTimeZone("Imaginary/Place")).toBe(false);
  });
  it.each(["2026-01-15T12:00:00Z", "2026-07-15T12:00:00Z", "2026-03-08T16:00:00Z"])("sets local hours across offsets on %s", (instant) => {
    const result = atLocalTime(new Date(instant), 10, 15, "America/New_York");
    expect(getHour(result, "America/New_York")).toBe(10); expect(result.getUTCMinutes()).toBe(15);
  });
  it("keeps sunset in the destination evening even on a UTC server", async () => {
    const sunset = await new MockSunsetProvider().getSunset(40.7, -74, new Date("2026-07-15T22:00:00Z"), "America/New_York");
    expect(getHour(sunset!, "America/New_York")).toBeGreaterThanOrEqual(19);
    expect(getHour(sunset!, "America/New_York")).toBeLessThanOrEqual(21);
  });
  it("handles overnight periods, week wrap, 24/7, missing hours, and exclusive close times", () => {
    const hours = { periods: [{ open: { day: 6, hour: 22 }, close: { day: 0, hour: 2 } }] };
    expect(isOpenAt(hours, 0, new Date("2026-12-27T01:00:00Z"))).toBe(true);
    expect(isOpenAt(hours, 0, new Date("2026-12-27T02:00:00Z"))).toBe(false);
    expect(isOpenAt({ periods: [{ open: { day: 0, hour: 0 } }] }, 0, new Date())).toBe(true);
    expect(isOpenAt(undefined, 0, new Date())).toBeNull();
    expect(isOpenAt({ periods: [] }, 0, new Date())).toBe(false);
  });
});

it("keeps browser-imported modules and their runtime dependency graph free of server imports", () => {
  const entries = ["services/routing/routeModel", "services/analysis/gapFillScoring", "services/analysis/planPairs", "services/analysis/suggestionScoring", "services/analysis/transportPoll", "services/analysis/conflictAnalysis", "services/analysis/tripAnalysisCompute", "services/commentary/thirdFriendMessages", "utils/scoring", "services/llm/mockLlmProvider"];
  const seen = new Set<string>();
  function visit(file: string) {
    if (seen.has(file)) return; seen.add(file);
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      if (ts.isImportDeclaration(statement)) {
        const clause = statement.importClause;
        if (clause?.isTypeOnly) continue;
        if (!clause?.name && clause?.namedBindings && ts.isNamedImports(clause.namedBindings) && clause.namedBindings.elements.every((e) => e.isTypeOnly)) continue;
      } else if (statement.isTypeOnly) continue;
      const name = statement.moduleSpecifier.text;
      expect(name, file).not.toMatch(/firebase-admin|firebase-functions|(^|\/)config(\.|$)|^node:/);
      expect(builtinModules.includes(name), file).toBe(false);
      if (name.startsWith(".")) {
        const child = resolve(dirname(file), name + ".ts");
        expect(existsSync(child), child).toBe(true); visit(child);
      }
    }
  }
  entries.forEach((name) => visit(resolve("functions/src", name + ".ts")));
});

it("filters explicit dietary constraints even with an injected places provider", async () => {
  const searchCandidates = async () => [place("steak", { name: "Steak House" }), place("veggie", { name: "Vegetarian Cafe" })];
  const getTravelTime = async () => ({ durationMinutes: 5, reliability: "high" as const, provider: "mock" as const });
  const result = await scoreGapFill({ prev: { lat: 0, lng: 0, endTime: new Date(2026, 6, 11, 13) }, next: { lat: 0, lng: 0, startTime: new Date(2026, 6, 11, 15) }, spareMinutes: 90, confirmedPreferences: [pref("vegan", "constraint")], budgetPerPerson: 100 }, { places: { searchCandidates, getPlace: async () => null }, routing: { getTravelTime } });
  expect(result.map((p) => p.placeId)).toEqual(["veggie"]);
});
it("treats no early mornings as a gap-fill constraint in the destination zone", async () => {
  const getTravelTime = async () => ({ durationMinutes: 5, reliability: "high" as const, provider: "mock" as const });
  const result = await scoreGapFill({ prev: { lat: 0, lng: 0, endTime: new Date("2026-12-28T13:00:00Z") }, next: { lat: 0, lng: 0, startTime: new Date("2026-12-28T16:00:00Z") }, spareMinutes: 90, confirmedPreferences: [pref("no_early_mornings", "constraint")], budgetPerPerson: 100, timeZone: "America/New_York" }, { places: { searchCandidates: async () => [place("cafe")], getPlace: async () => null }, routing: { getTravelTime } });
  expect(result).toEqual([]);
});
