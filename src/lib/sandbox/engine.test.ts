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

  const settle = () => vi.advanceTimersByTimeAsync(3000);
  const confirm = async (text: string) => {
    void engine.sendChatMessage({ uid: "demo-alex", name: "Alex", text });
    await settle();
    for (const p of getState().preferences.filter((x) => x.status === "suggested" && x.proposedBy === "thirdFriend" && x.id !== "pref-uber")) {
      engine.setPreference(p.id, { status: "confirmed" }, "demo-alex");
    }
    await settle();
  };
  const offer = () => getState().recommendations.find((r) => r.status === "active");
  const nearby = () => getState().suggestions.filter((x) => x.status === "active");

  it("opens on the offer its own scoring would pick", async () => {
    const { recommendation: seeded, explanation } = offer()!;
    engine.updateSettings({ pace: "balanced" });
    await settle();
    expect(offer()!.recommendation).toMatchObject(seeded);
    expect(offer()!.explanation).toEqual(explanation);
  });

  it("drops meat places the moment vegetarian is confirmed", async () => {
    await engine.openRoom();
    expect(nearby().map((x) => x.name)).toContain("Katz's Delicatessen");
    await confirm("I'm vegetarian");
    expect(nearby().map((x) => x.name)).not.toContain("Katz's Delicatessen");
    expect(nearby().length).toBeGreaterThanOrEqual(6);
  });

  it("follows a tighter budget", async () => {
    await confirm("keep it under $60 a day");
    expect(getState().analysis.budget.targetPerPerson).toBe(120);
    expect(getState().analysis.budget.status).toBe("over");
  });

  it("stops suggesting what somebody ruled out", async () => {
    await engine.openRoom();
    await confirm("no museums please");
    expect(nearby().some((x) => x.category === "museum")).toBe(false);
    const names = nearby().length;
    engine.dismissSuggestion(nearby()[0].id);
    expect(nearby().length).toBe(names - 1);
  });

  it("keeps the schedule intact after accepting any offer", async () => {
    engine.updateStopSchedule("stop-dinner-dumbo", { day: 1, startTime: new Date(stop("stop-dinner-dumbo").startTime.getTime() + 25 * MIN), endTime: new Date(stop("stop-dinner-dumbo").endTime.getTime() + 25 * MIN) });
    await settle();
    engine.decideRecommendation(offer()!.id, "accepted");
    await settle();
    expect(getState().conflicts.filter((c) => !c.resolved)).toEqual([]);
  });

  it("never asks again about a gap somebody skipped", async () => {
    const id = offer()!.id;
    engine.decideRecommendation(id, "dismissed");
    await confirm("I'd love a museum and great coffee");
    expect(getState().recommendations.find((r) => r.id === id)!.status).toBe("dismissed");
    expect(offer()).toBeUndefined();
  });

  it("blocks rides over the group's price cap", async () => {
    await confirm("no rides over $10");
    expect(getState().polls[0].options.filter((o) => o.isBlocked)).toHaveLength(2);
  });

  it("adds a nearby place at the chosen time and takes it off the list", async () => {
    await engine.openRoom();
    const pick = nearby()[0];
    const start = new Date(stop("stop-evening-dinner").endTime.getTime() + 60 * MIN);
    engine.addSuggestion(pick.id, 2, "demo-sam", start);
    await settle();
    expect(getState().stops.find((x) => x.placeId === pick.placeId)).toMatchObject({ day: 2, startTime: start });
    expect(nearby().map((x) => x.id)).not.toContain(pick.id);
  });
});

describe("changing your mind", () => {
  const active = () => getState().recommendations.filter((r) => r.status === "active");
  const settle = () => vi.advanceTimersByTimeAsync(1000);

  it("removes a stop, stops warning about it, and puts it back as it was", async () => {
    const before = stop("stop-dinner-dumbo");
    const cost = getState().analysis!.budget.estimatedPerPerson;
    engine.setStopStatus(before.id, "rejected");
    await settle();
    expect(getState().conflicts.every((c) => c.resolved)).toBe(true);
    expect(getState().analysis!.budget.estimatedPerPerson).toBeLessThan(cost);

    engine.setStopStatus(before.id, before.status);
    await settle();
    expect(stop(before.id)).toMatchObject({ status: before.status, startTime: before.startTime, endTime: before.endTime });
    expect(getState().conflicts.filter((c) => !c.resolved)).toHaveLength(1);
    expect(getState().analysis!.budget.estimatedPerPerson).toBe(cost);
  });

  it("never offers a place somebody removed", async () => {
    engine.decideRecommendation(active()[0].id, "accepted");
    await settle();
    const added = getState().stops.at(-1)!;
    engine.setStopStatus(added.id, "rejected");
    await settle();
    expect(active().map((r) => r.recommendation.placeId)).not.toContain(added.placeId);
  });

  it("adds the alternative that was picked, without breaking the schedule", async () => {
    const offer = active()[0];
    const other = (offer.recommendation.alternatives as Array<{ placeId: string; name: string }>)[0];
    const broken = getState().conflicts.filter((c) => !c.resolved).length;
    engine.decideRecommendation(offer.id, "accepted", other.placeId);
    await settle();
    expect(stop(`stop-from-${offer.id}`)).toMatchObject({ name: other.name, placeId: other.placeId });
    expect(stop(`stop-from-${offer.id}`).lat).toEqual(expect.any(Number));
    expect(getState().conflicts.filter((c) => !c.resolved)).toHaveLength(broken);
  });

  it("brings back a skipped offer, a hidden place and a demo that was started over", async () => {
    const offer = active()[0];
    engine.decideRecommendation(offer.id, "dismissed");
    engine.restoreRecommendation(offer.id);
    await settle();
    expect(active().map((r) => r.id)).toContain(offer.id);

    await engine.openRoom();
    const place = getState().suggestions.find((x) => x.status === "active")!;
    engine.dismissSuggestion(place.id);
    engine.restoreSuggestion(place.id);
    expect(getState().suggestions.find((x) => x.id === place.id)!.status).toBe("active");

    engine.setStopStatus("stop-museum", "rejected");
    const undo = resetSandbox();
    expect(stop("stop-museum").status).not.toBe("rejected");
    undo();
    expect(stop("stop-museum").status).toBe("rejected");
  });
});

describe("drafting in the demo", () => {
  const propose = async () => {
    const pending = engine.proposeDrafts();
    await vi.advanceTimersByTimeAsync(100);
    return pending;
  };

  it("clears the plan, drafts a new one that works, and undoes both", async () => {
    const original = getState().stops.map((s) => s.id);
    const bringBack = engine.clearPlan();
    expect(getState().stops).toEqual([]);
    expect(getState().preferences.length).toBeGreaterThan(0);

    const [best] = await propose();
    const id = engine.applyDraft(best, "demo-alex");
    await vi.advanceTimersByTimeAsync(1000);
    expect(getState().stops).toHaveLength(best.stops.length);
    expect(getState().conflicts.filter((c) => !c.resolved)).toEqual([]);
    expect(getState().analysis.budget.status).toBe("under");
    // The price shown before choosing is the price in the header after.
    expect(getState().analysis.budget.estimatedPerPerson).toBeCloseTo(best.costPerPerson, 1);

    engine.undoDraft(id);
    await vi.advanceTimersByTimeAsync(1000);
    expect(getState().stops).toEqual([]);
    bringBack();
    expect(getState().stops.map((s) => s.id)).toEqual(original);
  });

  it("has nothing to draft while every day has a plan", async () => {
    expect(await propose()).toEqual([]);
  });
});

describe("swapping in the demo", () => {
  it("fixes the broken dinner with somewhere closer, and undo restores it", async () => {
    const before = { ...stop("stop-dinner-dumbo") };
    const options = await engine.findSwaps(before.id);
    expect(options.length).toBeGreaterThan(0);
    engine.swapStop(before.id, options[0]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(stop(before.id)).toMatchObject({ name: options[0].name, startTime: before.startTime, category: "meal" });
    engine.swapStop(before.id, null);
    await vi.advanceTimersByTimeAsync(3000);
    expect(stop(before.id)).toMatchObject({ name: before.name, placeId: before.placeId, estimatedCostPerPerson: before.estimatedCostPerPerson });
    expect(getState().conflicts.filter((x) => !x.resolved)).toHaveLength(1);
  });

  it("brings an over-budget weekend down", async () => {
    const cost = getState().analysis.budget.estimatedPerPerson;
    const saving = (await engine.findSaving(40))!;
    engine.swapStop(saving.stopId, saving.option);
    await vi.advanceTimersByTimeAsync(3000);
    expect(getState().analysis.budget.estimatedPerPerson).toBeCloseTo(cost - saving.option.saves, 0);
  });
});
