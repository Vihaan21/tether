import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  } as Storage;
}

vi.stubGlobal("localStorage", memoryStorage());
vi.stubGlobal("sessionStorage", memoryStorage());
vi.stubGlobal("window", { location: { search: "", href: "http://localhost/" }, addEventListener: () => undefined });

const engine = await import("./engine");
const { getState, resetSandbox } = await import("./store");
const stop = (id: string) => getState().stops.find((s) => s.id === id)!;
const MIN = 60000;

beforeEach(() => {
  vi.useFakeTimers();
  resetSandbox();
});
afterEach(() => vi.useRealTimers());

describe("demo trip", () => {
  it("opens with the one broken connection and one open offer", () => {
    const open = getState().conflicts.filter((c) => !c.resolved);
    expect(open.map((c) => c.affectedStopIds)).toEqual([["stop-museum", "stop-dinner-dumbo"]]);
    expect(getState().recommendations.filter((r) => r.status === "active")).toHaveLength(1);
  });

  it("delivers the ride the group voted for, at the price and time quoted", async () => {
    const poll = getState().polls[0];
    const quoted = poll.options.find((o) => o.id === "opt-ferry-subway")!;
    engine.votePoll(poll.id, "demo-alex", quoted.id);
    await vi.advanceTimersByTimeAsync(5000);
    expect(getState().polls[0].resolutionOptionId).toBe(quoted.id);
    expect(stop("stop-dinner-dumbo").transportFromPrevious).toMatchObject({
      mode: "ferry",
      durationMinutes: quoted.durationMinutes,
      estimatedCostPerPerson: quoted.costPerPerson,
    });
  });

  it("clears the conflict when the later stop moves by the suggested amount", async () => {
    const dinner = stop("stop-dinner-dumbo");
    const by = 25 * MIN;
    engine.updateStopSchedule(dinner.id, {
      day: 1,
      startTime: new Date(dinner.startTime.getTime() + by),
      endTime: new Date(dinner.endTime.getTime() + by),
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(getState().conflicts.every((c) => c.resolved)).toBe(true);
  });

  it("withdraws an offer when its gap closes and brings one back when it reopens", async () => {
    const offer = getState().recommendations.find((r) => r.status === "active")!;
    const [before, after] = offer.relatedStopIds.map(stop);
    const original = { day: after.day, startTime: after.startTime, endTime: after.endTime };
    const start = new Date(before.endTime.getTime() + 30 * MIN);
    engine.updateStopSchedule(after.id, { day: after.day, startTime: start, endTime: new Date(start.getTime() + 60 * MIN) });
    await vi.advanceTimersByTimeAsync(1000);
    expect(getState().recommendations.find((r) => r.id === offer.id)).toBeUndefined();

    engine.updateStopSchedule(after.id, original);
    await vi.advanceTimersByTimeAsync(1000);
    expect(getState().recommendations.some((r) => r.status === "active" && r.relatedStopIds[1] === after.id)).toBe(true);
  });

  it("drops work still in flight when the demo starts over", async () => {
    void engine.sendChatMessage({ uid: "demo-alex", name: "Alex", text: "Vegan only" });
    resetSandbox();
    await vi.advanceTimersByTimeAsync(2000);
    expect(getState().preferences.some((p) => p.value === "vegan")).toBe(false);
  });

  it("stores nothing it hears while listening is off", async () => {
    engine.updateSettings({ privacyMode: "manual_only" });
    void engine.sendChatMessage({ uid: "demo-alex", name: "Alex", text: "Vegan only" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(getState().preferences.some((p) => p.value === "vegan")).toBe(false);
  });
});
