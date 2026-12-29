/** The real triggers and the real recommendation code, run against an in-memory database. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockDb } from "./mockDb";
const state = vi.hoisted(() => ({ db: null as any }));
vi.mock("../src/utils/firestoreHelpers", () => ({
  db: () => state.db,
  postAgentMessage: async (trip: string, id: string, text: unknown) => {
    const path = `trips/${trip}/messages/${id}`;
    if (!state.db.data(path)) state.db.seed(path, { source: "agent", text: typeof text === "string" ? text : await (text as any)() });
  },
  bumpPlanVersion: async () => undefined,
}));
vi.mock("firebase-functions/v2", () => ({ logger: { error: (...a: unknown[]) => { throw new Error(JSON.stringify(a)); }, warn: vi.fn(), info: vi.fn() } }));
vi.mock("firebase-functions/v2/firestore", () => ({ onDocumentWritten: (_: any, f: any) => f, onDocumentUpdated: (_: any, f: any) => f, onDocumentCreated: (_: any, f: any) => f }));
vi.mock("firebase-functions/v2/https", () => ({ onCall: (...a: any[]) => a.at(-1), HttpsError: class extends Error {} }));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => new Date() } }));
import { checkNeighborConflicts, onPreferenceChanged } from "../src/triggers/checkNeighborConflicts";
import { extractPreferencesOnMessageWrite } from "../src/triggers/extractPreferencesOnMessageWrite";
import { onRecommendationAccepted } from "../src/triggers/generateGapFillRecommendation";
import { ensureTripSuggestions, onSuggestionAddedToPlan } from "../src/triggers/tripSuggestions";
import { priceTransportPoll, STANDARD_TRANSPORT_POLL } from "../src/services/analysis/transportPoll";

let db: MockDb;
// July in New York is four hours behind UTC.
const at = (hour: number, minute = 0) => new Date(Date.UTC(2027, 6, 10, hour + 4, minute));
const run = async (fn: any, event: any) => { const p = fn(event); await vi.advanceTimersByTimeAsync(2000); return p; };
const all = (kind: string) => [...db.records.entries()].filter(([k]) => k.startsWith(`trips/t/${kind}/`)).map(([k, v]) => ({ id: k.split("/").at(-1)!, ...v }) as any);
const stop = (id: string, from: Date, to: Date, extra = {}) => ({ placeId: `p-${id}`, name: id, category: "activity", lat: 40.7034, lng: -73.9948, day: 1, status: "confirmed", startTime: from, endTime: to, estimatedCostPerPerson: 0, transportFromPrevious: null, createdAt: new Date(0), updatedAt: new Date(0), ...extra });
const doc = (data: any) => ({ exists: !!data, data: () => data });
const saveStop = (id: string, data: any) => { db.seed(`trips/t/stops/${id}`, data); return run(checkNeighborConflicts, { params: { tripId: "t", stopId: id }, data: { before: doc(null), after: doc(data) } }); };
const confirm = (category: string, value: string | number, label = String(value)) => {
  const id = `pref-${value}`, base = { category, value, label, strength: 1, confirmedBy: ["u1"], updatedAt: new Date() };
  db.seed(`trips/t/preferences/${id}`, { ...base, status: "confirmed" });
  return run(onPreferenceChanged, { params: { tripId: "t", preferenceId: id }, data: { before: doc({ ...base, status: "suggested" }), after: doc({ ...base, status: "confirmed" }) } });
};
const say = (id: string, text: string) => { const m = { source: "user", text, senderId: "u1" }; db.seed(`trips/t/messages/${id}`, m); return run(extractPreferencesOnMessageWrite, { params: { tripId: "t", messageId: id }, data: { data: () => m } }); };
const offer = () => all("recommendations").find((r) => r.status === "active");

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2027-06-01T12:00:00Z"));
  db = state.db = new MockDb();
  db.seed("trips/t", { members: ["u1", "u2"], activePlanVersion: 1, destination: "New York City, NY", destinationLat: 40.7128, destinationLng: -74.006, timeZone: "America/New_York", startDate: at(0), endDate: new Date(at(0).getTime() + 86400000), settings: { budgetPerPerson: null, pace: "balanced", privacyMode: "chat_analysis_on" } });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected outbound request"); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("a real trip, start to finish", () => {
  it("hears a preference once, however often it is said", async () => {
    await say("m1", "Great food please");
    await say("m2", "seriously, great food, and a museum");
    expect(all("preferences").map((p) => p.value).sort()).toEqual(["food", "museum"]);
    expect(all("preferences").every((p) => p.status === "suggested")).toBe(true);
  });

  it("doesn't read chat when listening is off", async () => {
    db.data("trips/t")!.settings.privacyMode = "manual_only";
    await say("m1", "Vegan only");
    expect(all("preferences")).toEqual([]);
  });

  it("applies a confirmed daily budget", async () => {
    await saveStop("a", stop("a", at(12), at(13), { estimatedCostPerPerson: 70 }));
    expect(db.data("trips/t/analysis/current")!.budget.status).toBe("unknown");
    await confirm("budget", 90);
    expect(db.data("trips/t/analysis/current")!.budget).toMatchObject({ targetPerPerson: 180, status: "under" });
  });

  it("changes its offer and the nearby list when somebody turns out to be vegetarian", async () => {
    const katz = { lat: 40.7223, lng: -73.9874 };
    await confirm("interest", "food", "Great food");
    await run(ensureTripSuggestions, { auth: { uid: "u1" }, data: { tripId: "t" } });
    expect(all("suggestions").map((s) => s.name)).toContain("Katz's Delicatessen");
    db.seed("trips/t/stops/a", stop("a", at(10), at(11), katz));
    await saveStop("b", stop("b", at(15), at(16), katz));
    const before = offer();
    expect(before.recommendation.name).toBe("Katz's Delicatessen");

    await confirm("constraint", "vegetarian", "Vegetarian only");
    expect(offer().recommendation.name).not.toBe("Katz's Delicatessen");
    expect(offer().explanation.join(" ")).toContain("Serves vegetarian food");
    const nearby = all("suggestions").filter((s) => s.status === "active");
    expect(nearby.map((s) => s.name)).not.toContain("Katz's Delicatessen");
    expect(nearby.length).toBeGreaterThan(5);
  });

  it("blocks rides over a confirmed price cap", async () => {
    db.seed("trips/t/polls/p", { ...priceTransportPoll(STANDARD_TRANSPORT_POLL, { lat: 40.7396, lng: -74.0089 }, { lat: 40.7027, lng: -73.9934 }) });
    await confirm("constraint", "max_ride_cost_10");
    const options = db.data("trips/t/polls/p")!.options;
    expect(options.filter((o: any) => o.isBlocked).map((o: any) => o.id)).toEqual(["opt-uber-xl", "opt-rental-car"]);
  });

  it("adds an accepted offer without breaking the schedule", async () => {
    await saveStop("a", stop("a", at(12), at(12, 30)));
    await saveStop("b", stop("b", at(16), at(17), { lat: 40.7146, lng: -73.9677 }));
    const rec = offer();
    db.seed(`trips/t/recommendations/${rec.id}`, { ...rec, status: "accepted" });
    await run(onRecommendationAccepted, { params: { tripId: "t", recommendationId: rec.id }, data: { before: doc(rec), after: doc({ ...rec, status: "accepted" }) } });
    const id = `stop-from-${rec.id}`;
    await run(checkNeighborConflicts, { params: { tripId: "t", stopId: id }, data: { before: doc(null), after: doc(db.data(`trips/t/stops/${id}`)) } });
    expect(all("conflicts").filter((c) => !c.resolved)).toEqual([]);
    const added = db.data(`trips/t/stops/${id}`)!;
    expect(added.startTime.getMinutes() % 5).toBe(0);
    expect((added.endTime - added.startTime) / 60000).toBeGreaterThanOrEqual(30);
    expect(added.transportFromPrevious).toBeTruthy();
  });

  it("puts a nearby place at the time the member picked", async () => {
    const s = { placeId: "place-strand", name: "Strand Bookstore", category: "shopping", lat: 40.7332, lng: -73.9907, status: "active", estimatedCostPerPerson: 15, rating: 4.7, reviewCount: 19800 };
    await run(onSuggestionAddedToPlan, { params: { tripId: "t", suggestionId: "place-strand" }, data: { before: doc(s), after: doc({ ...s, status: "added", requestedDay: 2, requestedStartTime: at(14).toISOString() }) } });
    expect(all("stops")[0]).toMatchObject({ name: "Strand Bookstore", day: 2, startTime: at(14), category: "activity" });
  });

  it("times a sunset stop for the sunset", async () => {
    await saveStop("park", stop("park", at(17), at(18, 30)));
    await saveStop("dinner", stop("dinner", at(21, 15), at(22, 30), { category: "meal" })); // sunset is about 8:29
    const rec = offer();
    expect(rec.type).toBe("sunset");
    await run(onRecommendationAccepted, { params: { tripId: "t", recommendationId: rec.id }, data: { before: doc(rec), after: doc({ ...rec, status: "accepted" }) } });
    const added = db.data(`trips/t/stops/stop-from-${rec.id}`)!;
    const sunset = at(20, 29).getTime();
    expect(added.startTime.getTime()).toBeLessThan(sunset);
    expect(added.endTime.getTime()).toBeGreaterThan(sunset);
  });

  it("takes transit when the walk is unreasonable, sooner for people who can't walk far", async () => {
    await saveStop("a", stop("a", at(12), at(13)));
    await saveStop("b", stop("b", at(15), at(16), { lat: 40.7146 })); // about 21 minutes on foot
    expect(db.data("trips/t/stops/b")!.transportFromPrevious.mode).toBe("walk");
    await confirm("constraint", "limited_walking");
    expect(db.data("trips/t/stops/b")!.transportFromPrevious.mode).toBe("transit");
  });
});
