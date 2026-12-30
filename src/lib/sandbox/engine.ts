/**
 * What Cloud Functions do for real trips, run in the browser for the demo
 * trip. The decisions come from the same pure modules the server uses
 * (extraction rules, travel model, conflict classification, gap scoring,
 * poll resolution, budget); this file only applies them to local state.
 */
import { atTime, emptyDays, tripDayCount } from "../plan";
import { draftPlans, type Draft } from "../../../functions/src/services/analysis/draftPlan";
import { bestSaving, currentFields, swapFields, swapOptions, type SwapInput, type SwapOption } from "../../../functions/src/services/analysis/swapStop";
import { classifyConflict } from "../../../functions/src/services/analysis/conflictAnalysis";
import { pickAlternatives, scoreGapFill } from "../../../functions/src/services/analysis/gapFillScoring";
import {
  budgetLeftOnDay,
  dailyBudget,
  fitReasons,
  isRuledOut,
  kindOfStop,
  maxWalkMinutes,
  mealTimes,
  minGapMinutes,
  rideCap,
  slotInGap,
} from "../../../functions/src/services/analysis/placeFit";
import {
  findStaleConflictIds,
  findStaleRecommendationIds,
  getAdjacentPairs,
} from "../../../functions/src/services/analysis/planPairs";
import {
  mapToStopCategory,
  rankSuggestionCandidates,
} from "../../../functions/src/services/analysis/suggestionScoring";
import {
  applyRideCap,
  priceTransportPoll,
  resolvePollOutcome,
  shouldCreateTransportPoll,
  STANDARD_TRANSPORT_POLL,
} from "../../../functions/src/services/analysis/transportPoll";
import {
  computeBudget,
  computeFairness,
  computeFeasibility,
  computePreferenceSummary,
  computeUnresolvedDecisionCount,
} from "../../../functions/src/services/analysis/tripAnalysisCompute";
import {
  conflictMessage,
  conflictResolvedMessage,
  draftedMessage,
  freeTime,
  gapFillMessage,
  pollCreatedMessage,
  pollResolvedMessage,
  preferencesHeardMessage,
  recommendationAcceptedMessage,
} from "../../../functions/src/services/commentary/thirdFriendMessages";
import { mockLlmProvider } from "../../../functions/src/services/llm/mockLlmProvider";
import { mockPlacesProvider } from "../../../functions/src/services/places/mockPlacesProvider";
import { estimateRoute } from "../../../functions/src/services/routing/routeModel";
import type { RoutingProvider } from "../../../functions/src/services/routing/routingProvider";
import { DEMO_MEMBER_NAMES, DEMO_MEMBERS } from "../../data/mockTripData";
import type {
  PreferenceCategory,
  TransportLeg,
  TripPreference,
  TripSettings,
  TripStop,
} from "../../types/trip";
import { checkpoint, getSandboxUid, getState, mutate, onCreate, type SandboxState } from "./store";

const BUFFER_MINUTES = 10;

type OfferedPlace = {
  kinds?: string[];
  placeId: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  costPerPerson: number | null;
  rating: number | null;
  reviewCount: number | null;
  toMinutes: number;
  fromMinutes: number;
  visitMinutes: number;
  reasons?: string[];
};
const MINUTE = 60000;

const routing: RoutingProvider = { getTravelTime: async (req) => estimateRoute(req) };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function say(s: SandboxState, id: string, text: string, related: { stopId?: string; pollId?: string } = {}): void {
  if (s.messages.some((m) => m.id === id)) return;
  s.messages.push({
    id,
    senderId: "thirdFriend",
    text,
    source: "agent",
    createdAt: new Date(),
    relatedStopId: related.stopId ?? null,
    relatedPollId: related.pollId ?? null,
    idempotencyKey: id,
    extractedIntentStatus: "skipped",
  });
}

function travel(prev: TripStop, next: TripStop, mode: TransportLeg["mode"]) {
  return estimateRoute({
    origin: { lat: prev.lat, lng: prev.lng },
    destination: { lat: next.lat, lng: next.lng },
    mode,
    departureTime: prev.endTime,
  });
}

/** Keeps the chosen mode where there is one; otherwise walks short hops and rides long ones. */
function legBetween(prev: TripStop, next: TripStop, walkLimit: number): TransportLeg {
  let mode = next.transportFromPrevious?.mode ?? "walk";
  if (mode === "walk" && travel(prev, next, "walk").durationMinutes > walkLimit) mode = "transit";
  const route = travel(prev, next, mode);
  return {
    mode,
    label: `From ${prev.name}`,
    durationMinutes: route.durationMinutes,
    estimatedCostPerPerson: route.estimatedCostPerPerson ?? null,
    distanceMeters: route.distanceMeters,
    reliability: route.reliability,
    scenic: mode === "ferry",
  };
}

function refreshAnalysis(s: SandboxState): void {
  s.analysis = {
    planVersion: s.trip.activePlanVersion,
    budget: computeBudget(s.stops, { ...s.trip.settings, budgetPerPerson: dailyBudget(s.trip.settings, s.preferences) }, s.trip.members.length, s.polls, tripDayCount(s.trip)),
    feasibility: computeFeasibility(s.conflicts),
    fairness: computeFairness(s.preferences, s.messages, s.trip.members),
    preferenceSummary: computePreferenceSummary(s.preferences),
    unresolvedDecisionCount: computeUnresolvedDecisionCount(s.polls, s.conflicts),
    updatedAt: new Date(),
  };
}

/** Synchronous half of the re-plan: legs, conflicts, stale cleanup. */
function checkPlan(s: SandboxState, announce: boolean): void {
  const pairs = getAdjacentPairs(s.stops);
  const arrivals = new Set(pairs.map(([, next]) => next.id));
  for (const stop of s.stops) if (!arrivals.has(stop.id)) stop.transportFromPrevious = null;

  const staleConflicts = new Set(findStaleConflictIds(s.conflicts, s.stops));
  for (const c of s.conflicts) if (staleConflicts.has(c.id)) c.resolved = true;
  const staleRecs = new Set(findStaleRecommendationIds(s.recommendations, s.stops));
  s.recommendations = s.recommendations.filter((r) => !staleRecs.has(r.id));

  for (const [prev, next] of pairs) {
    const target = s.stops.find((x) => x.id === next.id)!;
    target.transportFromPrevious = legBetween(prev, next, maxWalkMinutes(s.preferences));
    const travelMinutes = target.transportFromPrevious.durationMinutes;
    const gap = Math.round((next.startTime.getTime() - prev.endTime.getTime()) / MINUTE);
    const result = classifyConflict(travelMinutes, gap, BUFFER_MINUTES);
    const id = `conflict-${[prev.id, next.id].sort().join("-")}`;
    const existing = s.conflicts.find((c) => c.id === id);

    if (!result) {
      if (existing && !existing.resolved) {
        existing.resolved = true;
        existing.updatedAt = new Date();
        if (announce) {
          say(
            s,
            newId(`${id}-resolved`),
            conflictResolvedMessage({ fromName: prev.name, toName: next.name, idempotencyKey: id }),
            { stopId: next.id },
          );
        }
      }
      continue;
    }

    const changed = !existing || existing.resolved || existing.severity !== result.severity;
    const conflict = {
      id,
      type: "travel_time" as const,
      severity: result.severity,
      affectedStopIds: [prev.id, next.id],
      travelTimeMinutes: travelMinutes,
      availableGapMinutes: gap,
      estimatedOverrunMinutes: result.overrunMinutes,
      explanation: conflictMessage({
        severity: result.severity,
        fromName: prev.name,
        toName: next.name,
        travelMinutes,
        gapMinutes: gap,
        idempotencyKey: id,
      }),
      suggestedFixes: [
        {
          id: "fix-move-stop",
          label: `Move ${next.name} later`,
          action: "move_stop" as const,
          payload: { stopId: next.id, addMinutes: result.overrunMinutes },
        },
      ],
      idempotencyKey: id,
      resolved: false,
      planVersion: s.trip.activePlanVersion,
      createdAt: existing?.createdAt ?? new Date(),
      updatedAt: new Date(),
    };
    s.conflicts = [...s.conflicts.filter((c) => c.id !== id), conflict];
    if (announce && changed) say(s, newId(`${id}-msg`), conflict.explanation, { stopId: next.id });
  }
  // An offer only stands while its gap does. Dropping it (not dismissing it) lets it return if the gap does.
  s.recommendations = s.recommendations.filter((r) => {
    if (r.status !== "active" || r.type !== "gap_fill") return true;
    const pair = pairs.find(([a, b]) => r.relatedStopIds[0] === a.id && r.relatedStopIds[1] === b.id);
    return pair !== undefined && spareBetween(...pair) >= minGapMinutes(s.trip.settings.pace);
  });
  refreshAnalysis(s);
}

/** Free minutes between two stops after travel and buffer. */
function spareBetween(prev: TripStop, next: TripStop): number {
  const leg = next.transportFromPrevious?.durationMinutes ?? 0;
  return (next.startTime.getTime() - prev.endTime.getTime()) / MINUTE - leg - BUFFER_MINUTES;
}

/**
 * Finds one good stop for each long open gap, and swaps an open offer when a
 * better one appears (someone confirmed "vegetarian", say). Never re-asks
 * about a gap the group already decided.
 */
async function fillGaps(announce: boolean): Promise<void> {
  const s = getState();
  const minGap = minGapMinutes(s.trip.settings.pace);
  for (const [prev, next] of getAdjacentPairs(s.stops)) {
    const spare = spareBetween(prev, next);
    const id = `rec-gapfill-${prev.id}-${next.id}`;
    const current = s.recommendations.find((r) => r.id === id);
    if (spare < minGap || (current && current.status !== "active")) continue;

    const ranked = await scoreGapFill(
      {
        prev: { lat: prev.lat, lng: prev.lng, endTime: prev.endTime, category: kindOfStop(prev) },
        next: { lat: next.lat, lng: next.lng, startTime: next.startTime, category: kindOfStop(next) },
        spareMinutes: spare,
        confirmedPreferences: s.preferences,
        budgetPerPerson: budgetLeftOnDay(dailyBudget(s.trip.settings, s.preferences), s.stops, prev.day),
        excludePlaceIds: s.stops.map((x) => x.placeId),
        dayMeals: mealTimes(s.stops, prev.day),
      },
      { places: mockPlacesProvider, routing },
    );
    const best = ranked[0];

    mutate((d) => {
      // The plan may have changed while scoring.
      const pair = getAdjacentPairs(d.stops).find(([a, b]) => a.id === prev.id && b.id === next.id);
      const open = d.recommendations.find((r) => r.id === id);
      if (!pair || spareBetween(...pair) < minGap || (open && open.status !== "active")) return;
      d.recommendations = d.recommendations.filter((r) => r.id !== id);
      if (!best) return;
      const { reasons, ...place } = best;
      d.recommendations.push({
        id,
        type: "gap_fill",
        proposedStopIds: [],
        recommendation: { ...place, alternatives: pickAlternatives(ranked) },
        explanation: [`You have ${freeTime(spare)} between ${prev.name} and ${next.name}`, ...reasons],
        relatedStopIds: [prev.id, next.id],
        idempotencyKey: id,
        createdAt: open?.createdAt ?? new Date(),
        expiresAt: null,
        status: "active",
        planVersion: d.trip.activePlanVersion,
      });
      if (announce && open?.recommendation.placeId !== best.placeId) {
        say(
          d,
          `${id}-${best.placeId}-msg`,
          gapFillMessage({
            spareMinutes: Math.round(spare),
            fromName: prev.name,
            toName: next.name,
            placeName: best.name,
            detourMinutes: best.detourMinutes,
            idempotencyKey: id,
          }),
          { stopId: next.id },
        );
      }
    });
  }
}

/** What people want changed, so every open suggestion gets another look. */
async function reconsider(): Promise<void> {
  mutate((s) => {
    checkPlan(s, true); // walking limits change how you get around
    s.polls = s.polls.map((p) => (p.status === "open" && p.category === "transport" ? applyRideCap(p, rideCap(s.preferences)) : p));
  });
  await Promise.all([fillGaps(true), rankNearby()]);
}

/** Fire-and-forget re-plan after a schedule change, like the stop-write trigger. */
async function replan(): Promise<void> {
  await wait(450);
  mutate((s) => checkPlan(s, true));
  await fillGaps(true);
}

/** Ranks places around the destination for this group. Keeps what people already added or hid. */
async function rankNearby(): Promise<void> {
  const s = getState();
  const candidates = await mockPlacesProvider.searchCandidates({
    center: { lat: s.trip.destinationLat ?? 40.7128, lng: s.trip.destinationLng ?? -74.006 },
    categories: [],
    radiusMeters: 7000,
    hardConstraints: [],
  });
  const decided = s.suggestions.filter((x) => x.status !== "active");
  const ranked = rankSuggestionCandidates({
    candidates,
    existingPlaceIds: [...s.stops, ...decided].map((x) => x.placeId),
    confirmedPreferences: s.preferences,
    budgetPerPerson: dailyBudget(s.trip.settings, s.preferences),
    limit: 8,
  });
  mutate((d) => {
    const kept = d.suggestions.filter((x) => x.status !== "active");
    const taken = new Set([...d.stops, ...kept].map((x) => x.placeId));
    d.suggestions = [
      ...kept,
      ...ranked.filter(({ candidate }) => !taken.has(candidate.placeId) && !isRuledOut(candidate, d.preferences)).map(({ candidate, score }) => ({
        id: candidate.placeId,
        placeId: candidate.placeId,
        name: candidate.name,
        category: candidate.categories[0] ?? "activity",
        categories: candidate.categories,
        lat: candidate.lat,
        lng: candidate.lng,
        rating: candidate.rating ?? null,
        reviewCount: candidate.reviewCount ?? null,
        estimatedCostPerPerson: candidate.estimatedCostPerPerson ?? null,
        priceLevel: candidate.priceLevel ?? null,
        score,
        fitReasons: fitReasons(candidate, d.preferences),
        providerAttribution: candidate.providerAttribution ?? null,
        providerUrl: null,
        sourceStopId: null,
        status: "active" as const,
        requestedDay: null,
        requestedStartTime: null,
        requestedByUid: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    ];
  });
}

onCreate((s) => checkPlan(s, false));

// --- Actions (same names and shapes as src/lib/actions.ts) ------------------

export async function sendChatMessage(input: { uid: string; name: string; text: string }): Promise<void> {
  const id = newId("msg");
  const analyse = getState().trip.settings.privacyMode === "chat_analysis_on";
  mutate((s) => {
    s.messages.push({
      id,
      senderId: input.uid,
      senderName: input.name,
      text: input.text,
      source: "user",
      createdAt: new Date(),
      relatedStopId: null,
      relatedPollId: null,
      idempotencyKey: null,
      extractedIntentStatus: analyse ? "pending" : "skipped",
    });
  });
  if (analyse) void hear(id, input.text);
}

async function hear(messageId: string, text: string): Promise<void> {
  const [{ intents }] = await Promise.all([
    mockLlmProvider.extractPreferences({ message: text, existingPreferences: [], tripDays: tripDayCount(getState().trip) }),
    wait(700),
  ]);
  mutate((s) => {
    const message = s.messages.find((m) => m.id === messageId);
    if (!message) return; // the demo was started over in the meantime
    message.extractedIntentStatus = "processed";
    const known = new Set(
      s.preferences.filter((p) => p.status !== "dismissed").map((p) => `${p.category}:${p.value}`),
    );
    const fresh = intents.filter((i) => !known.has(`${i.category}:${i.value}`));
    fresh.forEach((intent, i) => {
      s.preferences.push({
        id: `pref-${messageId}-${i}`,
        category: intent.category,
        value: intent.value,
        label: intent.label,
        strength: intent.sentiment === "require" ? 1 : intent.sentiment === "avoid" ? 0.8 : 0.6,
        confidence: intent.confidence,
        sourceMessageId: messageId,
        proposedBy: "thirdFriend",
        saidBy: message.senderId,
        confirmedBy: [],
        status: "suggested",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
    if (fresh.length > 0) {
      const id = `heard-${messageId}`;
      const summaryLine = fresh.map((i) => i.label.toLowerCase()).join(", ");
      say(s, id, preferencesHeardMessage({ summaryLine, idempotencyKey: id }));
    }
  });
}

export function setPreference(id: string, patch: Partial<TripPreference>, uid?: string): void {
  mutate((s) => {
    const pref = s.preferences.find((p) => p.id === id);
    if (!pref) return;
    Object.assign(pref, patch, { updatedAt: new Date() });
    if (uid && !pref.confirmedBy.includes(uid)) pref.confirmedBy.push(uid);
    if (s.polls.every((p) => p.category !== "transport") && shouldCreateTransportPoll(s.preferences)) {
      const pollId = "poll-transport-auto";
      const pair = getAdjacentPairs(s.stops)[0];
      s.polls.push({
        ...applyRideCap(
          pair ? priceTransportPoll(STANDARD_TRANSPORT_POLL, ...pair) : STANDARD_TRANSPORT_POLL,
          rideCap(s.preferences),
        ),
        relatedStopIds: pair?.map((x) => x.id),
        id: pollId,
        createdAt: new Date(),
      });
      say(
        s,
        `${pollId}-created`,
        pollCreatedMessage({
          question: STANDARD_TRANSPORT_POLL.question,
          recommendedTitle: "ferry + subway",
          idempotencyKey: pollId,
        }),
        { pollId },
      );
    }
    refreshAnalysis(s);
  });
  void reconsider();
}

export function addPreferences(
  uid: string,
  entries: Array<{ category: PreferenceCategory; value: string | number; label: string }>,
): void {
  mutate((s) => {
    for (const entry of entries) {
      s.preferences.push({
        ...entry,
        id: newId("pref"),
        strength: 1,
        sourceMessageId: null,
        proposedBy: uid,
        confirmedBy: [uid],
        status: "confirmed",
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    refreshAnalysis(s);
  });
  void reconsider();
}

function castVote(pollId: string, uid: string, optionId: string): void {
  mutate((s) => {
    const poll = s.polls.find((p) => p.id === pollId);
    if (!poll || poll.status !== "open") return;
    const votes = (s.pollVotes[pollId] ?? []).filter((v) => v.uid !== uid);
    votes.push({ uid, optionId, updatedAt: new Date() });
    s.pollVotes[pollId] = votes;

    const outcome = resolvePollOutcome({ poll, votes, memberCount: s.trip.members.length });
    if (outcome.status === "open") return;
    poll.status = outcome.status;
    poll.resolutionOptionId = outcome.resolutionOptionId;
    const winner = poll.options.find((o) => o.id === outcome.resolutionOptionId) ?? null;
    say(
      s,
      `poll-resolved-${pollId}`,
      pollResolvedMessage({
        question: poll.question,
        winningTitle: winner?.title ?? null,
        idempotencyKey: pollId,
      }),
      { pollId },
    );

    const mode = winner?.id.includes("ferry") ? "ferry" : winner?.id.includes("uber") ? "uber" : "rental_car";
    const arriving = s.stops.find((x) => x.id === poll.relatedStopIds?.[1]);
    if (winner && arriving?.transportFromPrevious) arriving.transportFromPrevious.mode = mode;
    checkPlan(s, true);
  });
}

export function votePoll(pollId: string, uid: string, optionId: string): void {
  castVote(pollId, uid, optionId);
  void letFriendsVote(pollId);
}

/** The other three travellers are scripted (the demo banner says so) unless another tab is playing them. */
async function letFriendsVote(pollId: string): Promise<void> {
  const run = getState().trip.createdAt.getTime();
  for (const uid of [DEMO_MEMBERS.sam, DEMO_MEMBERS.taylor, DEMO_MEMBERS.alex]) {
    await wait(1300);
    const s = getState();
    if (s.trip.createdAt.getTime() !== run) return; // started over
    const poll = s.polls.find((p) => p.id === pollId);
    if (!poll || poll.status !== "open") return;
    const played = uid === getSandboxUid() || Date.now() - (s.presence[uid] ?? 0) < 40_000;
    const voted = s.pollVotes[pollId]?.some((v) => v.uid === uid);
    if (!played && !voted) castVote(pollId, uid, poll.recommendedOptionId);
  }
}

export function updateStopSchedule(
  stopId: string,
  patch: Pick<TripStop, "day" | "startTime" | "endTime">,
): void {
  mutate((s) => {
    const stop = s.stops.find((x) => x.id === stopId);
    if (stop) Object.assign(stop, patch, { updatedAt: new Date() });
  });
  void replan();
}

function addStop(
  s: SandboxState,
  input: Pick<TripStop, "id" | "placeId" | "name" | "category" | "kinds" | "draftId" | "lat" | "lng" | "day" | "startTime" | "endTime"> & {
    cost: number | null;
    rating: number | null;
    reviewCount: number | null;
    score: number;
    reasons: string[];
    createdBy: string;
  },
): void {
  const { cost, rating, reviewCount, score, reasons, ...rest } = input;
  s.trip.activePlanVersion += 1;
  s.stops.push({
    ...rest,
    estimatedCostPerPerson: cost,
    transportFromPrevious: null,
    quality: {
      provider: "mock",
      rating,
      reviewCount,
      reviewConfidence: null,
      qualityScore: score,
      priceLevel: null,
      providerAttribution: "Sample data",
      providerUrl: null,
    },
    fitReasons: reasons,
    status: "confirmed",
    planVersion: s.trip.activePlanVersion,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

export function setStopStatus(stopId: string, status: TripStop["status"]): void {
  mutate((s) => {
    const stop = s.stops.find((x) => x.id === stopId);
    if (stop) Object.assign(stop, { status, updatedAt: new Date() });
  });
  void replan();
}

async function swapInput(): Promise<SwapInput> {
  const s = getState();
  const candidates = await mockPlacesProvider.searchCandidates({
    center: { lat: s.trip.destinationLat ?? 40.7128, lng: s.trip.destinationLng ?? -74.006 },
    categories: [],
    radiusMeters: 9000,
    hardConstraints: [],
  });
  return { stops: s.stops, candidates, preferences: s.preferences, budget: dailyBudget(s.trip.settings, s.preferences) };
}

export async function findSwaps(stopId: string): Promise<SwapOption[]> {
  const input = await swapInput();
  const stop = input.stops.find((x) => x.id === stopId);
  return stop ? swapOptions(stop, input) : [];
}

export async function findSaving(over: number): Promise<{ stopId: string; option: SwapOption } | null> {
  const found = bestSaving(await swapInput(), over);
  return found && { stopId: found.stop.id, option: found.option };
}

/** Pass null to go back to what was there before. */
export function swapStop(stopId: string, option: SwapOption | null): void {
  mutate((s) => {
    const stop = s.stops.find((x) => x.id === stopId);
    const fields = option ? swapFields(option) : stop?.swappedFrom;
    if (!stop || !fields) return;
    const next = getAdjacentPairs(s.stops).find(([a]) => a.id === stopId)?.[1];
    const after = s.stops.find((x) => x.id === next?.id);
    if (after?.transportFromPrevious?.mode === "transit") after.transportFromPrevious = null;
    Object.assign(stop, fields, { swappedFrom: option ? currentFields(stop) : null, swappedAt: option ? new Date() : null, transportFromPrevious: null, updatedAt: new Date() });
    s.suggestions = s.suggestions.filter((x) => x.placeId !== stop.placeId);
    checkPlan(s, true);
  });
  void replan();
}

/** Plans for the days nobody has touched, best first. Nothing changes until one is applied. */
export async function proposeDrafts(): Promise<Draft[]> {
  const s = getState();
  const candidates = await mockPlacesProvider.searchCandidates({
    center: { lat: s.trip.destinationLat ?? 40.7128, lng: s.trip.destinationLng ?? -74.006 },
    categories: [],
    radiusMeters: 7000,
    hardConstraints: [],
  });
  await wait(30); // let the button show it's working before the search runs
  return draftPlans({
    days: emptyDays(s.trip, s.stops),
    at: (day, minute) => new Date(atTime(s.trip, day, "00:00").setHours(0, minute)),
    candidates,
    preferences: s.preferences,
    budget: dailyBudget(s.trip.settings, s.preferences),
    pace: s.trip.settings.pace,
    planned: s.stops.filter((x) => x.status !== "rejected"),
    excludePlaceIds: s.stops.filter((x) => x.status === "rejected").map((x) => x.placeId),
  });
}

export function applyDraft(draft: Draft, uid: string): string {
  const draftId = newId("draft");
  mutate((s) => {
    const open = emptyDays(s.trip, s.stops);
    draft.stops.filter((x) => open.includes(x.day)).forEach((x, i) =>
      addStop(s, {
        id: `${draftId}-${i}`,
        draftId,
        placeId: x.placeId,
        name: x.name,
        category: x.category,
        kinds: x.kinds,
        lat: x.lat,
        lng: x.lng,
        day: x.day,
        startTime: x.startTime,
        endTime: x.endTime,
        cost: x.estimatedCostPerPerson,
        rating: x.rating,
        reviewCount: x.reviewCount,
        score: x.score,
        reasons: x.reasons,
        createdBy: uid,
      }),
    );
    const taken = new Set(draft.stops.map((x) => x.placeId));
    s.suggestions = s.suggestions.filter((x) => !taken.has(x.placeId));
    say(s, `drafted-${draftId}`, draftedMessage({ days: new Set(draft.stops.map((x) => x.day)).size, stops: draft.stops.length, costPerPerson: draft.costPerPerson, missing: draft.missing }));
    checkPlan(s, false);
  });
  void replan();
  return draftId;
}

export function undoDraft(draftId: string): void {
  mutate((s) => {
    s.stops = s.stops.filter((x) => x.draftId !== draftId);
    s.messages = s.messages.filter((m) => m.id !== `drafted-${draftId}`);
    checkPlan(s, false);
  });
  void rankNearby();
}

/** Empties the plan but keeps the chat and what people asked for. Returns a way back. */
export function clearPlan(): () => void {
  const undo = checkpoint();
  mutate((s) => {
    Object.assign(s, { stops: [], conflicts: [], recommendations: [], polls: [], pollVotes: {}, suggestions: [] });
    say(s, newId("cleared"), "The plan is empty again. I kept everything you asked for, so I can draft a new one from it.");
    refreshAnalysis(s);
  });
  void rankNearby();
  return undo;
}

export function restoreRecommendation(id: string): void {
  mutate((s) => {
    const rec = s.recommendations.find((r) => r.id === id);
    if (rec) rec.status = "active";
  });
  void replan(); // the gap may have changed since
}

export function restoreSuggestion(id: string): void {
  mutate((s) => {
    const item = s.suggestions.find((x) => x.id === id);
    if (item) item.status = "active";
  });
}

export function decideRecommendation(id: string, status: "accepted" | "dismissed", chosenPlaceId?: string): void {
  mutate((s) => {
    const rec = s.recommendations.find((r) => r.id === id);
    if (!rec || rec.status !== "active") return;
    rec.status = status;
    if (status !== "accepted") return;

    const prev = s.stops.find((x) => x.id === rec.relatedStopIds[0]);
    const next = s.stops.find((x) => x.id === rec.relatedStopIds[1]);
    if (!prev || !next) return;
    const offer = rec.recommendation as OfferedPlace & { alternatives?: OfferedPlace[] };
    const place = offer.alternatives?.find((a) => a.placeId === chosenPlaceId) ?? offer;
    addStop(s, {
      id: `stop-from-${id}`,
      placeId: place.placeId,
      name: place.name,
      category: mapToStopCategory([place.category]),
      kinds: place.kinds ?? [place.category],
      lat: place.lat,
      lng: place.lng,
      day: prev.day,
      ...slotInGap({ ...place, prevEnd: prev.endTime, nextStart: next.startTime, bufferMinutes: BUFFER_MINUTES }),
      cost: place.costPerPerson,
      rating: place.rating,
      reviewCount: place.reviewCount,
      score: 85,
      reasons: place === offer ? rec.explanation.slice(1) : place.reasons ?? [],
      createdBy: "thirdFriend",
    });
    // The onward hop starts somewhere new: walk it if it's now close.
    if (next.transportFromPrevious?.mode === "transit") next.transportFromPrevious = null;
    const suggestion = s.suggestions.find((x) => x.placeId === place.placeId);
    if (suggestion) suggestion.status = "added";
    say(s, `accepted-${id}`, recommendationAcceptedMessage({ placeName: place.name, idempotencyKey: id }));
    checkPlan(s, true);
  });
}

export function addSuggestion(id: string, day: number, uid: string, startTime: Date): void {
  mutate((s) => {
    const item = s.suggestions.find((x) => x.id === id);
    if (!item || item.status !== "active") return;
    item.status = "added";
    const category = mapToStopCategory([item.category]);
    addStop(s, {
      id: `stop-from-suggestion-${id}`,
      placeId: item.placeId,
      name: item.name,
      category,
      kinds: item.categories ?? [item.category],
      lat: item.lat,
      lng: item.lng,
      day,
      startTime,
      endTime: new Date(startTime.getTime() + (category === "meal" ? 75 : 60) * MINUTE),
      cost: item.estimatedCostPerPerson,
      rating: item.rating,
      reviewCount: item.reviewCount,
      score: item.score,
      reasons: [`${DEMO_MEMBER_NAMES[uid] ?? "Someone"} added this`],
      createdBy: uid,
    });
  });
  void replan();
}

export function dismissSuggestion(id: string): void {
  mutate((s) => {
    const item = s.suggestions.find((x) => x.id === id);
    if (item) item.status = "dismissed";
  });
}

export function updateSettings(patch: Partial<TripSettings>): void {
  mutate((s) => {
    Object.assign(s.trip.settings, patch);
    refreshAnalysis(s);
  });
  if (patch.pace || patch.budgetPerPerson !== undefined) void reconsider();
}

export function heartbeat(uid: string): void {
  mutate((s) => {
    s.presence[uid] = Date.now();
  });
}

export function leave(uid: string): void {
  mutate((s) => {
    delete s.presence[uid];
  });
}

export async function openRoom(): Promise<void> {
  if (getState().suggestions.length === 0) await rankNearby();
}
