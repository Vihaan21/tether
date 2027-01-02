import { getAdjacentPairs, getAffectedPairs, findStaleConflictIds, findStaleRecommendationIds, onlyTransportChanged } from "../services/analysis/planPairs";
import { DEFAULT_TIME_ZONE } from "../utils/dateTime";
/**
 * checkNeighborConflicts — docs/SPEC.md Section 12.2.
 * Trigger: trips/{tripId}/stops/{stopId} onWrite (create/update/delete).
 *
 * This single trigger also runs the gap-fill scoring pass (Section 12.3)
 * and the analysis-doc recompute (Section 12.5) for the same stop write,
 * per the spec's own suggestion ("can be invoked from the same trigger as
 * conflict-checking ... avoid redundant Firestore reads") — all three need
 * the same same-day stop list, so folding them together means one set of
 * reads instead of three separate trigger invocations racing each other.
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { config } from "../config";
import { db, postAgentMessage } from "../utils/firestoreHelpers";
import { minutesBetween } from "../utils/dateTime";
import { getRoutingProvider } from "../services/routing/providerFactory";
import { classifyConflict } from "../services/analysis/conflictAnalysis";
import { scoreGapFillCandidates } from "../services/analysis/gapFillAnalysis";
import { populateSuggestionsNearCenter, refreshSuggestions } from "../services/analysis/suggestionsAnalysis";
import { pickAlternatives } from "../services/analysis/gapFillScoring";
import { budgetLeftOnDay, dailyBudget, kindOfStop, maxWalkMinutes, mealTimes, minGapMinutes, rideCap } from "../services/analysis/placeFit";
import { applyRideCap } from "../services/analysis/transportPoll";
import { scoreSunsetCandidates } from "../services/analysis/sunsetAnalysis";
import { mockSunsetProvider } from "../services/sunset/mockSunsetProvider";
import {
  conflictMessage,
  conflictResolvedMessage,
  freeTime,
  gapFillMessage,
  sunsetSuggestionMessage,
} from "../services/commentary/thirdFriendMessages";
import { withOptionalGrokCommentary } from "../services/commentary/grokCommentary";
import { writeAnalysis } from "./calculateBudgetSummary";
import type { TravelMode } from "../services/routing/routingProvider";
import type { TripConflict, TripPoll, TripPreference, TripRecommendation, TripStop } from "../types/tripTypes";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toJsDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate();
  }
  return undefined;
}

function convertStop(data: FirebaseFirestore.DocumentData, id: string): TripStop {
  return {
    ...(data as TripStop),
    id,
    startTime: toJsDate(data.startTime) ?? new Date(0),
    endTime: toJsDate(data.endTime) ?? new Date(0),
    createdAt: toJsDate(data.createdAt) ?? new Date(0),
    updatedAt: toJsDate(data.updatedAt) ?? new Date(0),
  };
}

function conflictId(a: string, b: string): string {
  return `conflict-${[a, b].sort().join("-")}`;
}

function currentPair(stops: TripStop[], prev: TripStop, next: TripStop): boolean {
  return getAdjacentPairs(stops).some(([a, b]) =>
    a.id === prev.id && b.id === next.id && a.endTime.getTime() === prev.endTime.getTime() &&
    b.startTime.getTime() === next.startTime.getTime() && a.lat === prev.lat && a.lng === prev.lng &&
    b.lat === next.lat && b.lng === next.lng && (b.transportFromPrevious?.mode ?? "walk") === (next.transportFromPrevious?.mode ?? "walk"));
}

async function checkAndWriteConflict(tripId: string, prev: TripStop, next: TripStop, planVersion: number, walkLimit: number): Promise<{ feasible: boolean; spareMinutes: number; travelMinutes: number } | null> {
  let mode: TravelMode = next.transportFromPrevious?.mode ?? "walk";
  const routeBy = (by: TravelMode) => getRoutingProvider().getTravelTime({ origin: prev, destination: next, mode: by, departureTime: prev.endTime });
  let route = await routeBy(mode);
  if (mode === "walk" && route.durationMinutes > walkLimit) {
    mode = "transit";
    route = await routeBy(mode);
  }
  const availableGapMinutes = minutesBetween(prev.endTime, next.startTime);
  const classification = classifyConflict(route.durationMinutes, availableGapMinutes, config.defaultTransitionBufferMinutes);
  const leg = {
    mode, label: `From ${prev.name}`, durationMinutes: route.durationMinutes,
    estimatedCostPerPerson: route.estimatedCostPerPerson ?? null,
    distanceMeters: route.distanceMeters ?? null, reliability: route.reliability,
    scenic: next.transportFromPrevious?.scenic ?? mode === "ferry",
  };
  const committed = await db().runTransaction(async (tx) => {
    const [stopsSnap, conflictsSnap] = await Promise.all([
      tx.get(db().collection(`trips/${tripId}/stops`)),
      tx.get(db().collection(`trips/${tripId}/conflicts`).where("affectedStopIds", "array-contains", prev.id)),
    ]);
    if (!currentPair(stopsSnap.docs.map((d) => convertStop(d.data(), d.id)), prev, next)) return null;
    const existing = conflictsSnap.docs.find((d) => (d.data().affectedStopIds as string[] | undefined)?.includes(next.id));
    const id = existing?.id ?? conflictId(prev.id, next.id);
    const ref = db().collection(`trips/${tripId}/conflicts`).doc(id);
    if (JSON.stringify(next.transportFromPrevious) !== JSON.stringify(leg)) tx.update(db().collection(`trips/${tripId}/stops`).doc(next.id), { transportFromPrevious: leg });
    if (!classification) {
      if (existing?.data().resolved === false) tx.update(ref, { resolved: true, updatedAt: FieldValue.serverTimestamp() });
      return { id, resolved: existing?.data().resolved === false, explanation: "" };
    }
    const explanation = conflictMessage({ severity: classification.severity, fromName: prev.name, toName: next.name, travelMinutes: route.durationMinutes, gapMinutes: Math.round(availableGapMinutes), idempotencyKey: id });
    tx.set(ref, {
      type: "travel_time", severity: classification.severity, affectedStopIds: [prev.id, next.id],
      travelTimeMinutes: route.durationMinutes, availableGapMinutes: Math.round(availableGapMinutes),
      estimatedOverrunMinutes: classification.overrunMinutes, explanation,
      suggestedFixes: [
        { id: "fix-move-stop", label: `Move ${next.name} later`, action: "move_stop", payload: { stopId: next.id, addMinutes: classification.overrunMinutes } },
        { id: "fix-change-transport", label: "Switch to a faster transport mode", action: "change_transport", payload: { stopId: next.id, mode: "uber" } },
      ],
      idempotencyKey: id, resolved: false, planVersion,
      createdAt: existing?.data().createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { id, resolved: false, explanation };
  });
  if (!committed) return null;
  next.transportFromPrevious = leg;
  if (classification || committed.resolved) {
    const { id } = committed;
    const eventType = classification ? "conflict" : "conflict_resolved";
    const templateFallback = classification ? committed.explanation : conflictResolvedMessage({ fromName: prev.name, toName: next.name, idempotencyKey: id });
    await postAgentMessage(tripId, classification ? `${id}-msg-${classification.severity}` : `${id}-resolved`, () => withOptionalGrokCommentary({
      eventType, facts: { fromName: prev.name, toName: next.name, travelMinutes: route.durationMinutes, gapMinutes: Math.round(availableGapMinutes), ...(classification ? { severity: classification.severity } : {}) }, templateFallback,
    }), { relatedStopId: next.id });
  }
  return { feasible: !classification, spareMinutes: classification ? 0 : availableGapMinutes - route.durationMinutes - config.defaultTransitionBufferMinutes, travelMinutes: route.durationMinutes };
}

/** A person accepted or skipped it, so leave it alone. One withdrawn because the plan changed can come back. */
function decided(rec: FirebaseFirestore.DocumentData | undefined): boolean {
  return rec?.status === "accepted" || (rec?.status === "dismissed" && !rec.withdrawn);
}

async function writePairRecommendation(tripId: string, recId: string, prev: TripStop, next: TripStop, recommendation: Omit<TripRecommendation, "id">): Promise<boolean> {
  const ref = db().collection(`trips/${tripId}/recommendations`).doc(recId);
  return db().runTransaction(async (tx) => {
    const [stopsSnap, existing] = await Promise.all([tx.get(db().collection(`trips/${tripId}/stops`)), tx.get(ref)]);
    const stops = stopsSnap.docs.map((d) => convertStop(d.data(), d.id));
    if (!currentPair(stops, prev, next) || stops.some((stop) => stop.status !== "rejected" && stop.placeId === recommendation.recommendation.placeId)) return false;
    if (decided(existing.data())) return false;
    tx.set(ref, { ...recommendation, withdrawn: false, createdAt: existing.data()?.createdAt ?? FieldValue.serverTimestamp() }, { merge: true });
    return true;
  });
}

async function dismissPairRecommendations(tripId: string, prev: TripStop, next: TripStop, types: string[]): Promise<void> {
  await db().runTransaction(async (tx) => {
    const [stopsSnap, recsSnap] = await Promise.all([tx.get(db().collection(`trips/${tripId}/stops`)), tx.get(db().collection(`trips/${tripId}/recommendations`))]);
    if (!currentPair(stopsSnap.docs.map((d) => convertStop(d.data(), d.id)), prev, next)) return;
    for (const doc of recsSnap.docs) {
      const rec = doc.data();
      if (rec.status === "active" && types.includes(rec.type) && rec.relatedStopIds?.includes(prev.id) && rec.relatedStopIds?.includes(next.id)) tx.update(doc.ref, { status: "dismissed", withdrawn: true });
    }
  });
}

type PlanContext = {
  tripId: string;
  planVersion: number;
  timeZone: string;
  /** The trip's destination. */
  anchor: { lat: number; lng: number } | null;
  pace?: "relaxed" | "balanced" | "packed";
  stops: TripStop[];
  /** Places people took out of the plan. Suggesting them again would be annoying. */
  removedPlaceIds: string[];
  preferences: TripPreference[];
  budget: number | null;
};

async function runGapFillForPair(ctx: PlanContext, prev: TripStop, next: TripStop, spareMinutes: number): Promise<void> {
  const { tripId, planVersion } = ctx;
  const recId = `rec-gapfill-${prev.id}-${next.id}`;
  const recRef = db().collection(`trips/${tripId}/recommendations`).doc(recId);
  const existing = await recRef.get();
  if (decided(existing.data())) return;

  const candidates = await scoreGapFillCandidates({
    prev: { lat: prev.lat, lng: prev.lng, endTime: prev.endTime, category: kindOfStop(prev) },
    next: { lat: next.lat, lng: next.lng, startTime: next.startTime, category: kindOfStop(next) },
    spareMinutes,
    confirmedPreferences: ctx.preferences,
    budgetPerPerson: budgetLeftOnDay(ctx.budget, ctx.stops, prev.day),
    excludePlaceIds: [...ctx.stops.map((s) => s.placeId), ...ctx.removedPlaceIds],
    anchor: ctx.anchor,
    dayMeals: mealTimes(ctx.stops, prev.day),
    timeZone: ctx.timeZone,
  });

  if (candidates.length === 0) {
    await dismissPairRecommendations(tripId, prev, next, ["gap_fill"]);
    return;
  }

  const best = candidates[0];
  const alternatives = pickAlternatives(candidates);

  const recommendation: Omit<TripRecommendation, "id"> = {
    type: "gap_fill",
    proposedStopIds: [],
    recommendation: {
      placeId: best.placeId,
      name: best.name,
      category: best.category,
        kinds: best.kinds,
      lat: best.lat,
      lng: best.lng,
      costPerPerson: best.costPerPerson,
      detourMinutes: best.detourMinutes,
      toMinutes: best.toMinutes,
      fromMinutes: best.fromMinutes,
      visitMinutes: best.visitMinutes,
      rating: best.rating,
      reviewCount: best.reviewCount,
      providerAttribution: best.providerAttribution ?? null,
      providerUrl: best.providerUrl ?? null,
      alternatives: alternatives.map((a) => ({
        placeId: a.placeId,
        name: a.name,
        category: a.category,
        kinds: a.kinds,
        lat: a.lat,
        lng: a.lng,
        toMinutes: a.toMinutes,
        fromMinutes: a.fromMinutes,
        visitMinutes: a.visitMinutes,
        reasons: a.reasons,
        costPerPerson: a.costPerPerson,
        detourMinutes: a.detourMinutes,
        rating: a.rating,
        reviewCount: a.reviewCount,
        providerAttribution: a.providerAttribution ?? null,
        providerUrl: a.providerUrl ?? null,
      })),
    },
    explanation: [
      `You have ${freeTime(spareMinutes)} between ${prev.name} and ${next.name}`,
      ...best.reasons,
    ],
    relatedStopIds: [prev.id, next.id],
    idempotencyKey: recId,
    createdAt: existing.exists ? (existing.data()?.createdAt as Date) : (FieldValue.serverTimestamp() as unknown as Date),
    expiresAt: null,
    status: "active",
    planVersion,
  };

  if (!(await writePairRecommendation(tripId, recId, prev, next, recommendation))) return;
  if (existing.data()?.status === "active" && existing.data()?.recommendation?.placeId === best.placeId) return; // same offer, already announced

  await postAgentMessage(
    tripId,
    `${recId}-${best.placeId}-msg`,
    () =>
      withOptionalGrokCommentary({
        eventType: "gap_fill",
        facts: {
          spareMinutes: Math.round(spareMinutes),
          fromName: prev.name,
          toName: next.name,
          placeName: best.name,
          detourMinutes: best.detourMinutes,
        },
        templateFallback: gapFillMessage({
          spareMinutes: Math.round(spareMinutes),
          fromName: prev.name,
          toName: next.name,
          placeName: best.name,
          detourMinutes: best.detourMinutes,
          idempotencyKey: recId,
        }),
      }),
    { relatedStopId: next.id },
  );
}

/**
 * suggestSunsetSpot — docs/SPEC.md Section 12.7 / 27.1 (Phase 5 stretch
 * item #1). Folded into this trigger's per-pair loop for the same reason
 * gap-fill is (see this file's header comment): it needs the exact same
 * same-day adjacent-stop pair and travel-time data checkAndWriteConflict
 * already computed.
 *
 * Returns true when this pair's dinner is sunset-eligible (Section 12.7
 * steps 1-2) *and* a scenic candidate was actually found and written as an
 * active/existing recommendation — in which case the caller skips the
 * generic gap-fill recommendation for this same pair (1-3-1 pattern: one
 * targeted suggestion for this slot, not two competing ones). Returns
 * false whenever the sunset feature doesn't apply or found nothing worth
 * suggesting, so the caller falls back to the normal gap-fill path.
 */
async function runSunsetSuggestionForPair(ctx: PlanContext, prev: TripStop, dinner: TripStop, spareMinutes: number): Promise<boolean> {
  const { tripId, planVersion, timeZone } = ctx;
  const recId = `rec-sunset-${dinner.id}`;
  const recRef = db().collection(`trips/${tripId}/recommendations`).doc(recId);
  const existing = await recRef.get();
  if (decided(existing.data())) return false;

  if (spareMinutes < config.minSunsetSpareMinutes) {
    await dismissPairRecommendations(tripId, prev, dinner, ["sunset"]);
    return false;
  }

  const sunset = await mockSunsetProvider.getSunset(dinner.lat, dinner.lng, dinner.startTime, timeZone);
  if (!sunset) return false;

  const minutesBeforeDinner = minutesBetween(sunset, dinner.startTime);
  // Section 12.7 step 2: only 15-90 minutes before dinner counts.
  if (minutesBeforeDinner < 15 || minutesBeforeDinner > 90) {
    await dismissPairRecommendations(tripId, prev, dinner, ["sunset"]);
    return false;
  }

  const candidates = await scoreSunsetCandidates({
    prev: { lat: prev.lat, lng: prev.lng, endTime: prev.endTime },
    dinner: { lat: dinner.lat, lng: dinner.lng, startTime: dinner.startTime },
    spareMinutes,
    excludePlaceIds: [...ctx.stops.map((s) => s.placeId), ...ctx.removedPlaceIds],
    anchor: ctx.anchor,
    confirmedPreferences: ctx.preferences,
    budgetPerPerson: budgetLeftOnDay(ctx.budget, ctx.stops, prev.day),
  });
  if (candidates.length === 0) {
    await dismissPairRecommendations(tripId, prev, dinner, ["sunset"]);
    return false;
  }

  const best = candidates[0];

  const recommendation: Omit<TripRecommendation, "id"> = {
    type: "sunset",
    proposedStopIds: [],
    recommendation: {
      placeId: best.placeId,
      name: best.name,
      category: best.category,
      kinds: ["scenic"],
      lat: best.lat,
      lng: best.lng,
      costPerPerson: best.costPerPerson,
      detourMinutes: best.detourMinutes,
      toMinutes: best.toMinutes,
      fromMinutes: best.fromMinutes,
      sunsetAt: sunset.toISOString(),
      rating: best.rating,
      reviewCount: best.reviewCount,
      providerAttribution: best.providerAttribution ?? null,
      providerUrl: best.providerUrl ?? null,
    },
    explanation: [
      `Sunset is around ${Math.round(minutesBeforeDinner)} minutes before ${dinner.name}.`,
      ...best.reasons,
    ],
    relatedStopIds: [prev.id, dinner.id],
    idempotencyKey: recId,
    createdAt: FieldValue.serverTimestamp() as unknown as Date,
    expiresAt: null,
    status: "active",
    planVersion,
  };

  if (!(await writePairRecommendation(tripId, recId, prev, dinner, recommendation))) return false;

  await postAgentMessage(
    tripId,
    `${recId}-msg`,
    () =>
      withOptionalGrokCommentary({
        eventType: "sunset",
        facts: {
          dinnerName: dinner.name,
          placeName: best.name,
          minutesBeforeDinner: Math.round(minutesBeforeDinner),
        },
        templateFallback: sunsetSuggestionMessage({
          dinnerName: dinner.name,
          placeName: best.name,
          minutesBeforeDinner: Math.round(minutesBeforeDinner),
          idempotencyKey: recId,
        }),
      }),
    { relatedStopId: dinner.id },
  );

  return true;
}

async function loadPreferences(tripId: string): Promise<TripPreference[]> {
  const snap = await db().collection(`trips/${tripId}/preferences`).get();
  return snap.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));
}

/** Travel, conflicts and the one best offer for each of these connections. */
async function checkPairs(ctx: PlanContext, pairs: Array<[TripStop, TripStop]>): Promise<void> {
  const minGap = minGapMinutes(ctx.pace, config.minGapFillSpareMinutes);
  const walkLimit = maxWalkMinutes(ctx.preferences);
  for (const [prev, next] of pairs) {
    const result = await checkAndWriteConflict(ctx.tripId, prev, next, ctx.planVersion, walkLimit);
    if (!result) continue;
    if (!result.feasible || result.spareMinutes < minGap) {
      await dismissPairRecommendations(ctx.tripId, prev, next, result.feasible ? ["gap_fill"] : ["gap_fill", "sunset"]);
    }
    if (!result.feasible) continue;

    // There's no "dinner" category; the sunset check only ever matches evening meals.
    if (next.category === "meal" && (await runSunsetSuggestionForPair(ctx, prev, next, result.spareMinutes))) continue;
    if (result.spareMinutes >= minGap) await runGapFillForPair(ctx, prev, next, result.spareMinutes);
  }
}

function planContext(tripId: string, trip: FirebaseFirestore.DocumentData, everyStop: TripStop[], preferences: TripPreference[]): PlanContext {
  const stops = everyStop.filter((s) => s.status !== "rejected");
  return {
    tripId, stops, preferences,
    removedPlaceIds: everyStop.filter((s) => s.status === "rejected").map((s) => s.placeId),
    planVersion: trip.activePlanVersion ?? 1,
    timeZone: trip.timeZone ?? DEFAULT_TIME_ZONE,
    anchor: trip.destinationLat != null && trip.destinationLng != null ? { lat: Number(trip.destinationLat), lng: Number(trip.destinationLng) } : null,
    pace: trip.settings?.pace,
    budget: dailyBudget(trip.settings, preferences),
  };
}

/**
 * Someone confirmed or withdrew a preference, so every open suggestion gets
 * another look: offers and nearby places that now break a rule go away, better
 * ones replace them, and the budget and ride options follow the new limits.
 */
export const onPreferenceChanged = onDocumentWritten("trips/{tripId}/preferences/{preferenceId}", async (event) => {
  const { tripId, preferenceId } = event.params as { tripId: string; preferenceId: string };
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const counts = (p: typeof before) => p?.status === "confirmed";
  if (counts(before) === counts(after) && (!counts(after) || (before!.value === after!.value && before!.category === after!.category))) return;

  // The onboarding questions save several at once. Only the last one does the work.
  const order = (p: { updatedAt?: unknown }, id: string) => `${String(toJsDate(p.updatedAt)?.getTime() ?? 0).padStart(15, "0")}:${id}`;
  const superseded = (list: TripPreference[]) => after && list.some((p) => p.status === "confirmed" && order(p, p.id) > order(after, preferenceId));
  if (superseded(await loadPreferences(tripId))) return;
  await sleep(300);
  const preferences = await loadPreferences(tripId);
  if (superseded(preferences)) return;

  try {
    const trip = (await db().collection("trips").doc(tripId).get()).data();
    if (!trip) return;
    const [stopsSnap, pollsSnap] = await Promise.all([
      db().collection(`trips/${tripId}/stops`).get(),
      db().collection(`trips/${tripId}/polls`).where("status", "==", "open").get(),
    ]);
    const cap = rideCap(preferences);
    for (const doc of pollsSnap.docs) {
      const poll = doc.data() as TripPoll;
      if (poll.category !== "transport") continue;
      const { options, recommendedOptionId } = applyRideCap(poll, cap);
      if (JSON.stringify(options) !== JSON.stringify(poll.options)) await doc.ref.update({ options, recommendedOptionId });
    }

    const ctx = planContext(tripId, trip, stopsSnap.docs.map((d) => convertStop(d.data(), d.id)), preferences);
    await checkPairs(ctx, getAdjacentPairs(ctx.stops));
    await writeAnalysis(tripId);
    if (trip.destinationLat != null && trip.destinationLng != null) {
      await refreshSuggestions({ tripId, center: { lat: trip.destinationLat, lng: trip.destinationLng }, confirmedPreferences: preferences, budgetPerPerson: ctx.budget });
    }
  } catch (err) {
    logger.error("onPreferenceChanged: refresh failed", { tripId, error: err instanceof Error ? err.message : String(err) });
  }
});

export const checkNeighborConflicts = onDocumentWritten(
  "trips/{tripId}/stops/{stopId}",
  async (event) => {
    const { tripId, stopId } = event.params as { tripId: string; stopId: string };
    const beforeSnap = event.data?.before;
    const afterSnap = event.data?.after;
    const beforeExists = beforeSnap?.exists ?? false;
    const afterExists = afterSnap?.exists ?? false;
    if (!beforeExists && !afterExists) return;
    if (beforeExists && afterExists && onlyTransportChanged(beforeSnap!.data()!, afterSnap!.data()!)) return;

    // A draft adds or removes a dozen stops in one write. Its first stop checks the whole plan for all of them.
    const draftId = beforeExists !== afterExists ? ((afterSnap?.data() ?? beforeSnap?.data())?.draftId as string | undefined) : undefined;
    if (draftId && stopId !== `draft-${draftId}-0`) return;

    await sleep(700);
    const freshSnap = await db().collection(`trips/${tripId}/stops`).doc(stopId).get();
    const superseded = freshSnap.exists !== afterExists || (afterExists && toJsDate(freshSnap.data()?.updatedAt)?.getTime() !== toJsDate(afterSnap!.data()?.updatedAt)?.getTime());

    try {
      const tripSnap = await db().collection("trips").doc(tripId).get();
      const trip = tripSnap.data();
      if (!trip) return;

      const beforeStop = beforeExists ? convertStop(beforeSnap!.data()!, stopId) : null;
      const { allStops, everyStop } = await db().runTransaction(async (tx) => {
        const [stopsSnap, conflictsSnap, recsSnap] = await Promise.all([
          tx.get(db().collection(`trips/${tripId}/stops`)),
          tx.get(db().collection(`trips/${tripId}/conflicts`)),
          tx.get(db().collection(`trips/${tripId}/recommendations`)),
        ]);
        const everyStop = stopsSnap.docs.map((d) => convertStop(d.data(), d.id));
        const allStops = everyStop.filter((s) => s.status !== "rejected");
        const conflicts = conflictsSnap.docs.map((d) => ({ ...(d.data() as TripConflict), id: d.id }));
        const recs = recsSnap.docs.map((d) => ({ ...(d.data() as TripRecommendation), id: d.id }));
        for (const id of findStaleConflictIds(conflicts, allStops)) tx.update(db().collection(`trips/${tripId}/conflicts`).doc(id), { resolved: true, updatedAt: FieldValue.serverTimestamp() });
        for (const id of findStaleRecommendationIds(recs, allStops)) tx.update(db().collection(`trips/${tripId}/recommendations`).doc(id), { status: "dismissed", withdrawn: true });
        const arrivals = new Set(getAdjacentPairs(allStops).map(([, next]) => next.id));
        const affectedDays = new Set([beforeStop?.day, afterSnap?.data()?.day, allStops.find((s) => s.id === stopId)?.day]);
        for (const stop of allStops) {
          if ((draftId || affectedDays.has(stop.day)) && !arrivals.has(stop.id) && stop.transportFromPrevious !== null) {
            tx.update(db().collection(`trips/${tripId}/stops`).doc(stop.id), { transportFromPrevious: null });
            stop.transportFromPrevious = null;
          }
        }
        return { allStops, everyStop };
      });
      // Coalesce new-position checks, but retain bridges left on earlier days.
      const pairs = draftId
        ? getAdjacentPairs(allStops)
        : getAffectedPairs(allStops, beforeStop, stopId).filter(([a, b]) => !superseded || (a.id !== stopId && b.id !== stopId));
      const ctx = planContext(tripId, trip, everyStop, await loadPreferences(tripId));
      await checkPairs(ctx, pairs);

      await writeAnalysis(tripId);

      // A newly-created stop is a new anchor point in the trip — expand
      // the nearby-suggestions browse list around it too (Section 3's
      // "based on what the group drags into the plan, figure out what
      // else is nearby"), not just around the original destination
      // center. Update-only writes (drag reschedule) don't re-trigger
      // this — the stop's location didn't change.
      if (!beforeExists && afterExists && !draftId) {
        const newStop = freshSnap.data();
        if (newStop?.lat != null && newStop?.lng != null) {
          await populateSuggestionsNearCenter({
            tripId,
            center: { lat: newStop.lat, lng: newStop.lng },
            sourceStopId: stopId,
            confirmedPreferences: ctx.preferences,
            budgetPerPerson: ctx.budget,
          });
        }
      }
    } catch (err) {
      logger.error("checkNeighborConflicts: analysis pipeline failed", {
        tripId,
        stopId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },
);
