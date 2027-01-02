import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockDb } from "./mockDb";
const mocks = vi.hoisted(() => ({ state: { db: null as any }, route: vi.fn(), gap: vi.fn(), sunset: vi.fn(), populate: vi.fn(), analysis: vi.fn(), post: vi.fn() }));
vi.mock("../src/utils/firestoreHelpers", () => ({ db: () => mocks.state.db, postAgentMessage: mocks.post, bumpPlanVersion: vi.fn() }));
vi.mock("firebase-functions/v2", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (_: any, fn: any) => fn, onDocumentUpdated: (_: any, fn: any) => fn }));
vi.mock("firebase-functions/v2/https", () => ({ onCall: (fn: any) => fn, HttpsError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => new Date(), arrayUnion: (...values: any[]) => ({ __arrayUnion: values }), increment: (value: number) => ({ __increment: value }) } }));
vi.mock("../src/config", () => ({ config: { defaultTransitionBufferMinutes: 10, minGapFillSpareMinutes: 45, minSunsetSpareMinutes: 20, useMockProviders: true, useMockAi: true, demoMode: true } }));
vi.mock("../src/services/routing/providerFactory", () => ({ getRoutingProvider: () => ({ getTravelTime: mocks.route }) }));
vi.mock("../src/services/analysis/gapFillAnalysis", () => ({ scoreGapFillCandidates: mocks.gap }));
vi.mock("../src/services/analysis/sunsetAnalysis", () => ({ scoreSunsetCandidates: mocks.sunset, SUNSET_STOP_MINUTES: 20 }));
vi.mock("../src/services/analysis/suggestionsAnalysis", async () => {
  const { mapToStopCategory } = await import("../src/services/analysis/suggestionScoring");
  return { populateSuggestionsNearCenter: mocks.populate, mapToStopCategory };
});
vi.mock("../src/triggers/calculateBudgetSummary", () => ({ writeAnalysis: mocks.analysis }));
vi.mock("../src/services/commentary/grokCommentary", () => ({ withOptionalGrokCommentary: async (input: any) => input.templateFallback }));
import { checkNeighborConflicts } from "../src/triggers/checkNeighborConflicts";
import { onRecommendationAccepted } from "../src/triggers/generateGapFillRecommendation";
import { joinTrip } from "../src/triggers/joinTrip";
import { createTrip } from "../src/triggers/createTrip";
import { resolvePollOnVote, createDecisionPoll } from "../src/triggers/createDecisionPoll";
import { ensureTripSuggestions } from "../src/triggers/tripSuggestions";
import { STANDARD_TRANSPORT_POLL } from "../src/services/analysis/transportPoll";
const trigger = (fn: any, event: any) => fn(event);
const stopPath = (id: string) => "trips/t/stops/" + id;
const stop = (id: string, day: number, hour: number, mode = "walk") => ({ id, placeId: "place-" + id, name: id, category: "activity", lat: hour, lng: 0, day, status: "confirmed", startTime: new Date(Date.UTC(2026,11,28,hour)), endTime: new Date(Date.UTC(2026,11,28,hour,30)), transportFromPrevious: { mode, label: "Old leg", durationMinutes: 999, estimatedCostPerPerson: 999 }, createdAt: new Date(0), updatedAt: new Date(0) });
let db: MockDb;
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-28T12:00:00Z"));
  db = new MockDb(); mocks.state.db = db;
  db.seed("trips/t", { members: ["u1","u2","u3"], activePlanVersion: 1, settings: { budgetPerPerson: 100 }, destination: "Atlantis" });
  mocks.route.mockReset().mockResolvedValue({ durationMinutes: 10, distanceMeters: 500, estimatedCostPerPerson: 3, reliability: "high", provider: "mock" });
  mocks.gap.mockReset().mockResolvedValue([]); mocks.sunset.mockReset().mockResolvedValue([]);
  mocks.populate.mockReset().mockResolvedValue(0); mocks.analysis.mockReset(); mocks.post.mockReset();
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected outbound request"); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
async function writeStop(before: any, after: any, id: string) {
  const event = { params: { tripId: "t", stopId: id }, data: { before: { exists: !!before, data: () => before }, after: { exists: !!after, data: () => after } } };
  const pending = trigger(checkNeighborConflicts, event);
  await vi.advanceTimersByTimeAsync(700); await pending;
}

describe("stop analysis integration", () => {
  it("cleans stale docs and recomputes the new neighbors and the old-day bridge", async () => {
    const before = stop("moved", 1, 12, "uber");
    const after = { ...stop("moved", 2, 12, "uber"), updatedAt: new Date() };
    for (const item of [stop("a", 1, 10), stop("b", 1, 14, "transit"), stop("c", 2, 10), after, stop("d", 2, 14, "ferry")]) db.seed(stopPath(item.id), item);
    db.seed("trips/t/conflicts/old", { type: "travel_time", affectedStopIds: ["a","moved"], resolved: false });
    db.seed("trips/t/recommendations/old", { type: "gap_fill", relatedStopIds: ["a","moved"], status: "active" });
    db.seed("trips/t/recommendations/accepted", { type: "sunset", relatedStopIds: ["moved","b"], status: "accepted" });
    await writeStop(before, after, "moved");
    expect(db.data("trips/t/conflicts/old")?.resolved).toBe(true);
    expect(db.data("trips/t/recommendations/old")?.status).toBe("dismissed");
    expect(db.data("trips/t/recommendations/accepted")?.status).toBe("accepted");
    expect(mocks.route.mock.calls.map(([r]) => [r.origin.name, r.destination.name, r.mode])).toEqual([["a","b","transit"],["c","moved","uber"],["moved","d","ferry"]]);
    expect(db.data(stopPath("b"))?.transportFromPrevious).toMatchObject({ label: "From a", durationMinutes: 10, mode: "transit" });
    expect(db.data(stopPath("a"))?.transportFromPrevious).toBeNull(); expect(db.data(stopPath("c"))?.transportFromPrevious).toBeNull();
    const legWrites = db.writes.filter((w) => w.path.includes("/stops/"));
    expect(legWrites.every((w) => Object.keys(w.data).join() === "transportFromPrevious")).toBe(true);
    expect(db.data(stopPath("b"))?.updatedAt).toEqual(new Date(0));
    expect(mocks.gap.mock.calls[0][0].excludePlaceIds).toEqual(expect.arrayContaining(["place-a", "place-b", "place-moved"]));
    expect(mocks.gap.mock.calls[0][0].timeZone).toBe("America/New_York");
  });
  it("clears the arrival leg of a stop moved to the start of a day", async () => {
    const before = stop("moved",1,12,"uber"), after = { ...stop("moved",2,9,"uber"), updatedAt: new Date() };
    db.seed(stopPath("moved"),after); db.seed(stopPath("next"),stop("next",2,12));
    await writeStop(before,after,"moved");
    expect(db.data(stopPath("moved"))?.transportFromPrevious).toBeNull();
    expect(db.data(stopPath("next"))?.transportFromPrevious.label).toBe("From moved");
  });
  it("ignores derived-leg-only writes", async () => {
    const before = stop("a",1,10), after = { ...before, transportFromPrevious: null };
    await writeStop(before,after,"a");
    expect(mocks.route).not.toHaveBeenCalled(); expect(db.transactionCalls).toBe(0); expect(mocks.analysis).not.toHaveBeenCalled();
  });
  it("does not write stale route results after a stop moves while routing", async () => {
    const before = stop("b",1,12), after = { ...before, updatedAt: new Date() };
    db.seed(stopPath("a"),stop("a",1,10)); db.seed(stopPath("b"),after);
    mocks.route.mockImplementation(async () => { db.seed(stopPath("b"),{ ...after, day: 2 }); return { durationMinutes: 500, reliability: "high", provider: "mock" }; });
    await writeStop(before,after,"b");
    expect([...db.records.keys()].filter((p) => p.includes("/conflicts/"))).toEqual([]);
    expect(db.data(stopPath("b"))?.transportFromPrevious.label).toBe("Old leg");
  });
});

describe("callables and recommendation acceptance", () => {
  it("returns needsLocation and writes no coordinates when geocoding cannot resolve", async () => {
    const result = await trigger(ensureTripSuggestions, { auth: { uid: "u1" }, data: { tripId: "t" } });
    expect(result).toEqual({ created: 0, needsLocation: true }); expect(db.writes).toEqual([]); expect(mocks.populate).not.toHaveBeenCalled();
  });
  it("keeps the last membership slot atomic under simultaneous joins", async () => {
    db.seed("trips/t", { members: ["a","b","c","d","e"] });
    const results = await Promise.allSettled(["x","y"].map((uid) => trigger(joinTrip, { auth: { uid }, data: { tripId: "t" } })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(db.data("trips/t")?.members).toHaveLength(6); expect(db.transactionCalls).toBe(2);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "failed-precondition" } });
  });
  it("validates and stores the optional trip time zone", async () => {
    const request = { auth: { uid: "u1" }, data: { name: "Trip", destination: "London", startDate: "2026-12-28", endDate: "2026-12-29", timeZone: "Invalid/Zone" } };
    await expect(trigger(createTrip, request)).rejects.toThrow("timeZone");
    const result = await trigger(createTrip, { ...request, data: { ...request.data, timeZone: "Europe/London" } });
    expect(db.data("trips/"+result.tripId)?.timeZone).toBe("Europe/London");
  });
  it("maps an accepted Google recommendation category and preserves its attribution URL", async () => {
    db.seed(stopPath("a"),stop("a",1,10)); db.seed(stopPath("b"),stop("b",1,14));
    const after = { status: "accepted", type: "gap_fill", relatedStopIds: ["a","b"], planVersion: 1, explanation: ["Fits the route", "Good food"], recommendation: { name: "Lunch", placeId: "google-id", category: "food", lat: 0, lng: 0, detourMinutes: 5, providerAttribution: "Google Places", providerUrl: "https://maps.google.com/example" } };
    await trigger(onRecommendationAccepted, { params: { tripId: "t", recommendationId: "rec" }, data: { before: { data: () => ({ status: "active" }) }, after: { data: () => after } } });
    expect(db.data(stopPath("stop-from-rec"))).toMatchObject({ category: "meal", lat: 0, lng: 0, quality: { provider: "google", providerAttribution: "Google Places", providerUrl: "https://maps.google.com/example" } });
  });
});

describe("poll plan application", () => {
  const voteEvent = { params: { tripId: "t", pollId: "p", uid: "u2" } };
  function seedPoll(relatedStopIds?: string[], optionId = "opt-uber-xl") {
    db.seed("trips/t/polls/p", { ...STANDARD_TRANSPORT_POLL, ...(relatedStopIds ? { relatedStopIds } : {}) });
    for (const uid of ["u1","u2"]) db.seed("trips/t/polls/p/votes/"+uid, { uid, optionId });
    db.seed(stopPath("a"),stop("a",1,10)); db.seed(stopPath("b"),stop("b",1,12));
  }
  it.each([["opt-ferry-subway","ferry"],["opt-uber-xl","uber"],["opt-rental-car","rental_car"]])("applies %s to the related leg", async (optionId, mode) => {
    seedPoll(["a","b"],optionId);
    await trigger(resolvePollOnVote,voteEvent);
    expect(db.data("trips/t/polls/p")?.status).toBe("resolved");
    expect(db.data(stopPath("b"))?.transportFromPrevious).toMatchObject({ mode, label: "From a" });
    expect(db.data("trips/t")?.activePlanVersion).toBe(2);
    await trigger(resolvePollOnVote,voteEvent); expect(db.data("trips/t")?.activePlanVersion).toBe(2);
  });
  it("does not change a leg for legacy polls with no related pair", async () => {
    seedPoll(); await trigger(resolvePollOnVote,voteEvent);
    expect(db.data("trips/t/polls/p")?.status).toBe("resolved"); expect(db.data(stopPath("b"))?.transportFromPrevious.mode).toBe("walk");
  });
  it("does not apply a winner to a pair that has ceased to be adjacent", async () => {
    seedPoll(["a","b"]); db.seed(stopPath("middle"),stop("middle",1,11));
    await trigger(resolvePollOnVote,voteEvent); expect(db.data(stopPath("b"))?.transportFromPrevious.mode).toBe("walk");
  });
  it("ignores votes from users who are no longer members", async () => {
    seedPoll(["a","b"]); db.seed("trips/t/polls/p/votes/u2",{ uid: "u2", optionId: "opt-ferry-subway" });
    db.seed("trips/t/polls/p/votes/outsider",{ uid: "outsider", optionId: "opt-uber-xl" });
    await trigger(resolvePollOnVote,voteEvent); expect(db.data("trips/t/polls/p")?.status).toBe("open");
  });
  it("creates a transport poll tied to an actual adjacent pair", async () => {
    db.seed(stopPath("a"),stop("a",1,10)); db.seed(stopPath("b"),stop("b",1,12));
    db.seed("trips/t/preferences/ferry",{ category: "transport", status: "confirmed", value: "ferry" });
    db.seed("trips/t/preferences/uber",{ category: "transport", status: "confirmed", value: "uber" });
    await trigger(createDecisionPoll,{ params: { tripId: "t", preferenceId: "uber" }, data: { after: { data: () => ({ category: "transport", status: "confirmed" }) } } });
    expect(db.data("trips/t/polls/poll-transport-auto")?.relatedStopIds).toEqual(["a","b"]);
  });
});
