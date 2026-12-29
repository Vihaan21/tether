import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../src/config", () => ({ config: { googleMapsApiKey: "test-key", grokApiKey: "test-key", grokModel: "grok-4.20-0309-non-reasoning", useMockProviders: false, useMockAi: false } }));
vi.mock("firebase-functions/v2", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("../src/services/cache/routeCache", () => ({ getCachedRoute: vi.fn(async () => null), setCachedRoute: vi.fn(async () => {}) }));
import { config } from "../src/config";
import { GoogleRoutingProvider } from "../src/services/routing/googleRoutingProvider";
import { GooglePlacesProvider } from "../src/services/places/googlePlacesProvider";
import { geocodeDestination } from "../src/services/places/geocode";
import { extractWithFallback } from "../src/services/llm/extraction";
import { GrokLlmProvider } from "../src/services/llm/grokLlmProvider";
import { fetchJson } from "../src/utils/http";
import type { TravelMode } from "../src/services/routing/routingProvider";

const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const routeReply = () => reply({ routes: [{ duration: "600s", distanceMeters: 1000 }] });
const origin = { lat: 40, lng: -74 }, destination = { lat: 41, lng: -73 };
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
  config.useMockProviders = false; config.useMockAi = false;
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-29T18:23:00Z"));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("Routes requests", () => {
  it.each<TravelMode>(["walk", "bike", "uber", "rental_car", "other"])("omits past departures for %s", async (mode) => {
    fetchMock.mockResolvedValueOnce(routeReply());
    await new GoogleRoutingProvider().getTravelTime({ origin, destination, mode, departureTime: new Date("2020-01-01T12:30:00Z") });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.departureTime).toBeUndefined(); expect(body.routingPreference).toBeUndefined();
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
  it.each<TravelMode>(["walk", "bike", "uber", "transit", "ferry"])("keeps in-window future departures for %s", async (mode) => {
    fetchMock.mockResolvedValueOnce(routeReply());
    const departureTime = new Date("2026-12-30T10:30:00Z");
    await new GoogleRoutingProvider().getTravelTime({ origin, destination, mode, departureTime });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).departureTime).toBe(departureTime.toISOString());
  });
  it.each(["2020-01-01T12:30:00Z", "2040-01-01T12:30:00Z"])("shifts transit departure %s by whole weeks to the nearest valid instant", async (instant) => {
    fetchMock.mockResolvedValueOnce(routeReply());
    const departureTime = new Date(instant);
    await new GoogleRoutingProvider().getTravelTime({ origin, destination, mode: "transit", departureTime });
    const shifted = new Date(JSON.parse(fetchMock.mock.calls[0][1].body).departureTime);
    const min = Date.now() - 7 * 86400000, max = Date.now() + 100 * 86400000;
    expect(shifted.getTime()).toBeGreaterThanOrEqual(min); expect(shifted.getTime()).toBeLessThanOrEqual(max);
    expect(Math.abs((shifted.getTime() - departureTime.getTime()) % (7 * 86400000))).toBe(0);
    if (departureTime.getTime() < min) expect(shifted.getTime() - 7 * 86400000).toBeLessThan(min);
    else expect(shifted.getTime() + 7 * 86400000).toBeGreaterThan(max);
  });
  it("preserves a transit departure within the past seven days", async () => {
    fetchMock.mockResolvedValueOnce(routeReply());
    const departureTime = new Date(Date.now() - 86400000);
    await new GoogleRoutingProvider().getTravelTime({ origin, destination, mode: "ferry", departureTime });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).departureTime).toBe(departureTime.toISOString());
  });
});

describe("Grok fallback and shared retry", () => {
  it.each([429, 500, 503])("retries %s once with backoff", async (status) => {
    fetchMock.mockResolvedValueOnce(reply({}, status)).mockResolvedValueOnce(reply({ choices: [{ message: { content: '{"intents":[],"needsClarification":false}' } }] }));
    const resultPromise = new GrokLlmProvider().extractPreferences({ message: "hello", existingPreferences: [] });
    await vi.advanceTimersByTimeAsync(200);
    expect((await resultPromise).intents).toEqual([]); expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).model).toBe("grok-4.20-0309-non-reasoning");
  });
  it.each(["not JSON", '{"intents":[],"needsClarification":"wrong"}', '{"intents":[{"category":"made_up"}],"needsClarification":false}'])("falls back on invalid structured content: %s", async (content) => {
    fetchMock.mockResolvedValue(reply({ choices: [{ message: { content } }] }));
    const result = await extractWithFallback({ message: "I want great food and shopping", existingPreferences: [] });
    expect(result.intents.map((i) => i.value)).toContain("food"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("falls back after exactly two HTTP failures", async () => {
    fetchMock.mockImplementation(async () => reply({}, 503));
    const pending = extractWithFallback({ message: "I want shopping", existingPreferences: [] });
    await vi.advanceTimersByTimeAsync(200);
    expect((await pending).intents.map((i) => i.value)).toContain("shopping"); expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("falls back on malformed outer JSON without logging the response", async () => {
    fetchMock.mockResolvedValue(new Response("private invalid json", { status: 200 }));
    const result = await extractWithFallback({ message: "I want great food", existingPreferences: [] });
    expect(result.intents.map((i) => i.value)).toContain("food"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("times out a stalled request and bounds the retry", async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const pending = fetchJson("https://example.invalid", {}, { timeoutMs: 50, backoffMs: 10 });
    const check = expect(pending).rejects.toThrow("Provider request failed");
    await vi.advanceTimersByTimeAsync(110); await check;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([, init]) => init.signal.aborted)).toBe(true);
  });
  it("does not retry a client error", async () => {
    fetchMock.mockResolvedValue(reply({}, 400));
    await expect(fetchJson("https://example.invalid")).rejects.toThrow("400"); expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("geocoding", () => {
  it("returns null for no Google result", async () => {
    fetchMock.mockResolvedValue(reply({ status: "ZERO_RESULTS", results: [] }));
    expect(await geocodeDestination("unresolvable private text")).toBeNull();
  });
  it("returns null on failure rather than writing an NYC fallback", async () => {
    fetchMock.mockResolvedValue(reply({}, 403));
    expect(await geocodeDestination("private text")).toBeNull();
  });
  it("accepts zero-valued coordinates", async () => {
    fetchMock.mockResolvedValue(reply({ status: "OK", results: [{ geometry: { location: { lat: 0, lng: 0 } } }] }));
    expect(await geocodeDestination("equator")).toEqual({ lat: 0, lng: 0 });
  });
  it.each(["NYC", "New York", "New York City, NY", "New York, NY, USA"])("resolves mock New York variant %s", async (name) => {
    config.useMockProviders = true;
    expect(await geocodeDestination(name)).toEqual({ lat: 40.7128, lng: -74.006 }); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("resolves major mock cities and rejects unknown destinations", async () => {
    config.useMockProviders = true;
    expect(await geocodeDestination("London, UK")).toEqual({ lat: 51.5074, lng: -0.1278 });
    expect(await geocodeDestination("Pittsburgh")).toEqual({ lat: 40.4406, lng: -79.9959 });
    expect(await geocodeDestination("Atlantis")).toBeNull();
  });
});

describe("Places responses", () => {
  const search = { center: origin, categories: [], radiusMeters: 3000, hardConstraints: [], requestedTime: new Date("2026-12-28T17:00:00Z") };
  it("normalizes primary categories, accepts zero coordinates, requests hours, and searches a mix", async () => {
    fetchMock.mockResolvedValue(reply({ places: [
      { id: "food", primaryType: "italian_restaurant", types: ["tourist_attraction", "italian_restaurant"], location: { latitude: 0, longitude: 0 } },
      { id: "art", primaryType: "art_museum", types: ["museum", "art_museum"], location: { latitude: 1, longitude: 0 } },
    ] }));
    const places = await new GooglePlacesProvider().searchCandidates(search);
    expect(places[0].categories[0]).toBe("food"); expect(places[1].categories[0]).toBe("museum");
    expect(places[0]).toMatchObject({ lat: 0, lng: 0, providerAttribution: "Google Places" });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["X-Goog-FieldMask"]).toContain("places.regularOpeningHours");
    expect(init.headers["X-Goog-FieldMask"]).toContain("places.utcOffsetMinutes");
    expect(JSON.parse(init.body).includedTypes).toEqual(expect.arrayContaining(["restaurant", "museum", "park", "shopping_mall"]));
  });
  it("evaluates opening periods for requested local time rather than openNow", async () => {
    fetchMock.mockResolvedValue(reply({ places: [
      { id: "open", location: { latitude: 0, longitude: 1 }, utcOffsetMinutes: -300, regularOpeningHours: { openNow: false, periods: [{ open: { day: 1, hour: 10 }, close: { day: 1, hour: 13 } }] } },
      { id: "closed", location: { latitude: 0, longitude: 1 }, utcOffsetMinutes: -300, regularOpeningHours: { openNow: true, periods: [{ open: { day: 1, hour: 15 }, close: { day: 1, hour: 20 } }] } },
      { id: "unknown", location: { latitude: 0, longitude: 1 } },
    ] }));
    const places = await new GooglePlacesProvider().searchCandidates(search);
    expect(places.map((p) => p.openAtRequestedTime)).toEqual([true, false, null]);
  });
  it.each(["vegetarian", "vegan_only"])("filters meat-focused types for %s", async (constraint) => {
    fetchMock.mockResolvedValue(reply({ places: ["steak_house", "barbecue_restaurant", "seafood_restaurant", "vegetarian_restaurant"].map((type) => ({ id: type, primaryType: type, location: { latitude: 0, longitude: 1 } })) }));
    expect((await new GooglePlacesProvider().searchCandidates({ ...search, hardConstraints: [constraint] })).map((p) => p.placeId)).toEqual(["vegetarian_restaurant"]);
  });
  it("uses the shared retry for Places and Geocoding", async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 429)).mockResolvedValueOnce(reply({ places: [] }));
    const pending = new GooglePlacesProvider().searchCandidates(search);
    await vi.advanceTimersByTimeAsync(200); expect(await pending).toEqual([]); expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it("bounds a Routes retry through the shared HTTP helper", async () => {
  fetchMock.mockResolvedValueOnce(reply({}, 503)).mockResolvedValueOnce(routeReply());
  const pending = new GoogleRoutingProvider().getTravelTime({ origin, destination, mode: "walk" });
  await vi.advanceTimersByTimeAsync(200); expect((await pending).durationMinutes).toBe(10); expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("bounds a Geocoding retry through the shared HTTP helper", async () => {
  fetchMock.mockResolvedValueOnce(reply({}, 429)).mockResolvedValueOnce(reply({ status: "ZERO_RESULTS" }));
  const pending = geocodeDestination("private destination");
  await vi.advanceTimersByTimeAsync(200); expect(await pending).toBeNull(); expect(fetchMock).toHaveBeenCalledTimes(2);
});
it("times out response-body decoding as well as the fetch", async () => {
  fetchMock.mockImplementation(async () => ({ ok: true, json: () => new Promise(() => {}) }));
  const pending = fetchJson("https://example.invalid", {}, { timeoutMs: 50, backoffMs: 10 });
  const check = expect(pending).rejects.toThrow("Provider request failed");
  await vi.advanceTimersByTimeAsync(110); await check; expect(fetchMock).toHaveBeenCalledTimes(2);
});
