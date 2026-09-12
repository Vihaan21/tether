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
import { populateSuggestionsNearCenter } from "../services/analysis/suggestionsAnalysis";
import { scoreSunsetCandidates } from "../services/analysis/sunsetAnalysis";
import { mockSunsetProvider } from "../services/sunset/mockSunsetProvider";
import {
  conflictMessage,
  conflictResolvedMessage,
  gapFillMessage,
  sunsetSuggestionMessage,
} from "../services/commentary/thirdFriendMessages";
import { withOptionalGrokCommentary } from "../services/commentary/grokCommentary";
import { writeAnalysis } from "./calculateBudgetSummary";
import type { TravelMode } from "../services/routing/routingProvider";
import type { TripConflict, TripPreference, TripRecommendation, TripStop } from "../types/tripTypes";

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

async function checkAndWriteConflict(
  tripId: string,
  prev: TripStop,
  next: TripStop,
  planVersion: number,
): Promise<{ feasible: boolean; spareMinutes: number; travelMinutes: number }> {
  const mode: TravelMode = next.transportFromPrevious?.mode ?? "walk";
  const route = await getRoutingProvider().getTravelTime({
    origin: { lat: prev.lat, lng: prev.lng },
    destination: { lat: next.lat, lng: next.lng },
    mode,
    departureTime: prev.endTime,
  });

  const availableGapMinutes = minutesBetween(prev.endTime, next.startTime);
  const classification = classifyConflict(
    route.durationMinutes,
    availableGapMinutes,
    config.defaultTransitionBufferMinutes,
  );

  // Reuse any existing conflict doc for this exact stop pair (e.g. one
  // authored directly by the seed script under a hand-picked id) instead of
  // always using our own deterministic id — otherwise a seeded fixture
  // conflict and a freshly recomputed one for the same pair would both
  // exist simultaneously and show as two conflict cards for one problem.
  const byPairQuery = await db()
    .collection(`trips/${tripId}/conflicts`)
    .where("affectedStopIds", "array-contains", prev.id)
    .get();
  const matchingExisting = byPairQuery.docs.find((d) =>
    (d.data().affectedStopIds as string[] | undefined)?.includes(next.id),
  );

  const id = matchingExisting?.id ?? conflictId(prev.id, next.id);
  const conflictRef = db().collection(`trips/${tripId}/conflicts`).doc(id);
  const existing = matchingExisting ?? (await conflictRef.get());

  if (!classification) {
    // Feasible now — resolve a previously-unresolved conflict if present.
    if (existing.exists && existing.data()?.resolved === false) {
      await conflictRef.set(
        { resolved: true, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      await postAgentMessage(
        tripId,
        `${id}-resolved`,
        () =>
          withOptionalGrokCommentary({
            eventType: "conflict_resolved",
            facts: { fromName: prev.name, toName: next.name },
            templateFallback: conflictResolvedMessage({
              fromName: prev.name,
              toName: next.name,
              idempotencyKey: id,
            }),
          }),
        { relatedStopId: next.id },
      );
    }
    const spareMinutes = availableGapMinutes - route.durationMinutes - config.defaultTransitionBufferMinutes;
    return { feasible: true, spareMinutes, travelMinutes: route.durationMinutes };
  }

  const conflict: Omit<TripConflict, "id"> = {
    type: "travel_time",
    severity: classification.severity,
    affectedStopIds: [prev.id, next.id],
    travelTimeMinutes: route.durationMinutes,
    availableGapMinutes: Math.round(availableGapMinutes),
    estimatedOverrunMinutes: classification.overrunMinutes,
    explanation: conflictMessage({
      severity: classification.severity,
      fromName: prev.name,
      toName: next.name,
      travelMinutes: route.durationMinutes,
      gapMinutes: Math.round(availableGapMinutes),
      idempotencyKey: id,
    }),
    suggestedFixes: [
      {
        id: "fix-move-stop",
        label: `Move ${next.name} later`,
        action: "move_stop",
        payload: { stopId: next.id, addMinutes: classification.overrunMinutes },
      },
      {
        id: "fix-change-transport",
        label: "Switch to a faster transport mode",
        action: "change_transport",
        payload: { stopId: next.id, mode: "uber" },
      },
    ],
    idempotencyKey: id,
    resolved: false,
    planVersion,
    createdAt: existing.exists ? (existing.data()?.createdAt as Date) : FieldValue.serverTimestamp() as unknown as Date,
    updatedAt: FieldValue.serverTimestamp() as unknown as Date,
  };

  await conflictRef.set(conflict, { merge: true });

  // One idempotent message per distinct conflict *state* (severity change
  // included) — see postAgentMessage's existence check. conflict.explanation
  // (the deterministic template) always stays the conflict *document's*
  // recorded explanation regardless of commentary settings — only the
  // posted chat message text is ever eligible for Grok phrasing.
  await postAgentMessage(
    tripId,
    `${id}-msg-${classification.severity}`,
    () =>
      withOptionalGrokCommentary({
        eventType: "conflict",
        facts: {
          severity: classification.severity,
          fromName: prev.name,
          toName: next.name,
          travelMinutes: route.durationMinutes,
          gapMinutes: Math.round(availableGapMinutes),
        },
        templateFallback: conflict.explanation,
      }),
    { relatedStopId: next.id },
  );

  return { feasible: false, spareMinutes: 0, travelMinutes: route.durationMinutes };
}

async function runGapFillForPair(
  tripId: string,
  prev: TripStop,
  next: TripStop,
  spareMinutes: number,
  planVersion: number,
): Promise<void> {
  if (spareMinutes < config.minGapFillSpareMinutes) return;

  const recId = `rec-gapfill-${prev.id}-${next.id}`;
  const recRef = db().collection(`trips/${tripId}/recommendations`).doc(recId);
  const existing = await recRef.get();
  // Never overwrite a user's decision.
  if (existing.exists && ["accepted", "dismissed"].includes(existing.data()?.status)) return;

  const prefsSnap = await db().collection(`trips/${tripId}/preferences`).get();
  const confirmedPreferences = prefsSnap.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));

  const tripSnap = await db().collection("trips").doc(tripId).get();
  const budgetPerPerson = tripSnap.data()?.settings?.budgetPerPerson ?? null;

  const candidates = await scoreGapFillCandidates({
    prev: { lat: prev.lat, lng: prev.lng, endTime: prev.endTime },
    next: { lat: next.lat, lng: next.lng, startTime: next.startTime },
    spareMinutes,
    confirmedPreferences,
    budgetPerPerson,
  });

  if (candidates.length === 0) return;

  const best = candidates[0];
  // Up to two alternatives, only when genuinely distinct (different category
  // or a meaningfully different price point) — 1-3-1 pattern, no choice overload.
  const alternatives = candidates
    .slice(1)
    .filter((c) => c.category !== best.category || Math.abs((c.costPerPerson ?? 0) - (best.costPerPerson ?? 0)) >= 10)
    .slice(0, 2);

  const recommendation: Omit<TripRecommendation, "id"> = {
    type: "gap_fill",
    proposedStopIds: [],
    recommendation: {
      placeId: best.placeId,
      name: best.name,
      category: best.category,
      lat: best.lat,
      lng: best.lng,
      costPerPerson: best.costPerPerson,
      detourMinutes: best.detourMinutes,
      rating: best.rating,
      reviewCount: best.reviewCount,
      alternatives: alternatives.map((a) => ({
        placeId: a.placeId,
        name: a.name,
        category: a.category,
        costPerPerson: a.costPerPerson,
        detourMinutes: a.detourMinutes,
        rating: a.rating,
        reviewCount: a.reviewCount,
      })),
    },
    explanation: [
      `You have about ${Math.round(spareMinutes)} free minutes between ${prev.name} and ${next.name}.`,
      ...best.reasons,
    ],
    relatedStopIds: [prev.id, next.id],
    idempotencyKey: recId,
    createdAt: existing.exists ? (existing.data()?.createdAt as Date) : (FieldValue.serverTimestamp() as unknown as Date),
    expiresAt: null,
    status: "active",
    planVersion,
  };

  await recRef.set(recommendation, { merge: true });

  await postAgentMessage(
    tripId,
    `${recId}-msg`,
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
async function runSunsetSuggestionForPair(
  tripId: string,
  prev: TripStop,
  dinner: TripStop,
  spareMinutes: number,
  planVersion: number,
): Promise<boolean> {
  const recId = `rec-sunset-${dinner.id}`;
  const recRef = db().collection(`trips/${tripId}/recommendations`).doc(recId);
  const existing = await recRef.get();
  // Never overwrite a user's decision, and don't re-derive an
  // already-active recommendation on every debounce cycle.
  if (existing.exists) return true;

  if (spareMinutes < config.minSunsetSpareMinutes) return false;

  const sunset = await mockSunsetProvider.getSunset(dinner.lat, dinner.lng, dinner.startTime);
  if (!sunset) return false;

  const minutesBeforeDinner = minutesBetween(sunset, dinner.startTime);
  // Section 12.7 step 2: only 15-90 minutes before dinner counts.
  if (minutesBeforeDinner < 15 || minutesBeforeDinner > 90) return false;

  const candidates = await scoreSunsetCandidates({
    prev: { lat: prev.lat, lng: prev.lng, endTime: prev.endTime },
    dinner: { lat: dinner.lat, lng: dinner.lng, startTime: dinner.startTime },
    spareMinutes,
  });
  if (candidates.length === 0) return false;

  const best = candidates[0];

  const recommendation: Omit<TripRecommendation, "id"> = {
    type: "sunset",
    proposedStopIds: [],
    recommendation: {
      placeId: best.placeId,
      name: best.name,
      category: best.category,
      lat: best.lat,
      lng: best.lng,
      costPerPerson: best.costPerPerson,
      detourMinutes: best.detourMinutes,
      rating: best.rating,
      reviewCount: best.reviewCount,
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

  await recRef.set(recommendation, { merge: true });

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

export const checkNeighborConflicts = onDocumentWritten(
  "trips/{tripId}/stops/{stopId}",
  async (event) => {
    const { tripId, stopId } = event.params as { tripId: string; stopId: string };
    const beforeSnap = event.data?.before;
    const afterSnap = event.data?.after;
    const beforeExists = beforeSnap?.exists ?? false;
    const afterExists = afterSnap?.exists ?? false;
    if (!beforeExists && !afterExists) return;

    // --- Debounce (Section 7): rapid drag events shouldn't each trigger a
    // full routing/places pass. Wait, then check whether this stop doc has
    // changed again since — if so, bail and let the newer invocation finish
    // the work. ---
    const capturedUpdatedAtMs = afterExists
      ? (toJsDate(afterSnap!.data()?.updatedAt)?.getTime() ?? null)
      : null;
    await sleep(700);

    const stopRef = db().collection(`trips/${tripId}/stops`).doc(stopId);
    const freshSnap = await stopRef.get();
    if (afterExists) {
      if (!freshSnap.exists) return; // deleted meanwhile — the delete event will handle it
      const freshUpdatedAtMs = toJsDate(freshSnap.data()?.updatedAt)?.getTime() ?? null;
      if (freshUpdatedAtMs !== capturedUpdatedAtMs) return; // stale, superseded by a newer write
    } else if (freshSnap.exists) {
      return; // recreated meanwhile — a create event will handle it
    }

    try {
      const tripSnap = await db().collection("trips").doc(tripId).get();
      const trip = tripSnap.data();
      if (!trip) return;
      const planVersion = trip.activePlanVersion ?? 1;

      const stopsSnap = await db().collection(`trips/${tripId}/stops`).get();
      const allStops = stopsSnap.docs
        .map((d) => convertStop(d.data(), d.id))
        .filter((s) => s.status !== "rejected");

      const changedDay = afterExists ? afterSnap!.data()?.day : beforeSnap!.data()?.day;
      const sameDayStops = allStops.filter((s) => s.day === changedDay).sort(
        (a, b) => a.startTime.getTime() - b.startTime.getTime(),
      );

      // Identify only the pairs adjacent to the changed stop.
      const pairs: Array<[TripStop, TripStop]> = [];
      if (afterExists) {
        const idx = sameDayStops.findIndex((s) => s.id === stopId);
        if (idx > 0) pairs.push([sameDayStops[idx - 1], sameDayStops[idx]]);
        if (idx >= 0 && idx < sameDayStops.length - 1) pairs.push([sameDayStops[idx], sameDayStops[idx + 1]]);
      } else {
        // Deleted — the stop is already absent from sameDayStops; find the
        // pair of stops that are now adjacent to each other where it used
        // to sit.
        const deletedStart = toJsDate(beforeSnap!.data()?.startTime);
        if (deletedStart) {
          const nextIdx = sameDayStops.findIndex((s) => s.startTime.getTime() > deletedStart.getTime());
          const prevIdx = nextIdx === -1 ? sameDayStops.length - 1 : nextIdx - 1;
          if (prevIdx >= 0 && nextIdx >= 0 && nextIdx < sameDayStops.length) {
            pairs.push([sameDayStops[prevIdx], sameDayStops[nextIdx]]);
          }
        }
      }

      for (const [prev, next] of pairs) {
        const result = await checkAndWriteConflict(tripId, prev, next, planVersion);
        if (!result.feasible) continue;

        // "meal" is the closest stop category to "dinner" (SPEC.md has no
        // separate dinner category) — the sunset-timing check inside
        // naturally self-limits to evening meals since lunch stops almost
        // never fall within 90 minutes of sunset.
        const sunsetHandled =
          next.category === "meal" &&
          (await runSunsetSuggestionForPair(tripId, prev, next, result.spareMinutes, planVersion));
        if (sunsetHandled) continue;

        await runGapFillForPair(tripId, prev, next, result.spareMinutes, planVersion);
      }

      await writeAnalysis(tripId);

      // A newly-created stop is a new anchor point in the trip — expand
      // the nearby-suggestions browse list around it too (Section 3's
      // "based on what the group drags into the plan, figure out what
      // else is nearby"), not just around the original destination
      // center. Update-only writes (drag reschedule) don't re-trigger
      // this — the stop's location didn't change.
      if (!beforeExists && afterExists) {
        const newStop = freshSnap.data();
        if (newStop?.lat != null && newStop?.lng != null) {
          const prefsSnap = await db().collection(`trips/${tripId}/preferences`).get();
          const confirmedPreferences = prefsSnap.docs.map(
            (d) => ({ ...(d.data() as TripPreference), id: d.id }),
          );
          await populateSuggestionsNearCenter({
            tripId,
            center: { lat: newStop.lat, lng: newStop.lng },
            sourceStopId: stopId,
            confirmedPreferences,
            budgetPerPerson: trip.settings?.budgetPerPerson ?? null,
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
