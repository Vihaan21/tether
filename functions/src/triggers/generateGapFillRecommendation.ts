import { mapToStopCategory } from "../services/analysis/suggestionScoring";
import { DEFAULT_TIME_ZONE } from "../utils/dateTime";
/**
 * generateGapFillRecommendation — docs/SPEC.md Section 12.3.
 *
 * The candidate-scoring/creation logic lives in checkNeighborConflicts.ts
 * (see that file's header comment for why: it needs the exact same
 * same-day stop list and travel-time data as conflict checking, so folding
 * the two together avoids a second redundant Firestore read + routing call
 * pass on every stop write).
 *
 * This file owns the *other* half of the gap-fill recommendation lifecycle
 * from docs/SPEC.md Section 22 ("Recommendation acceptance flow"): once a
 * trip member flips a recommendation's status to "accepted" (the only
 * write a client is permitted to make — see firestore.rules and
 * src/lib/actions.ts's acceptRecommendation), a Cloud Function — not the
 * client — creates the actual TripStop, bumps activePlanVersion, and posts
 * the "Added X to the plan" agent message. This keeps a single writer for
 * stop-creation-from-recommendation instead of a client/server race.
 */
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db, postAgentMessage, bumpPlanVersion } from "../utils/firestoreHelpers";
import { recommendationAcceptedMessage } from "../services/commentary/thirdFriendMessages";
import { withOptionalGrokCommentary } from "../services/commentary/grokCommentary";
import { getQualityScore, getPreferenceFitScore } from "../utils/scoring";
import { config } from "../config";
import { dailyBudget, slotInGap } from "../services/analysis/placeFit";
import { SUNSET_STOP_MINUTES } from "../services/analysis/sunsetAnalysis";
import type { TripPreference, TripStop } from "../types/tripTypes";

function toJsDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate();
  }
  return undefined;
}

export const onRecommendationAccepted = onDocumentUpdated(
  "trips/{tripId}/recommendations/{recommendationId}",
  async (event) => {
    const { tripId, recommendationId } = event.params as { tripId: string; recommendationId: string };
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;
    if (before.status === "accepted" || after.status !== "accepted") return; // only on the transition, once

    // Idempotency: a stop derived from this recommendation always gets the
    // same deterministic id, so even if this trigger somehow re-ran, it
    // would overwrite the same stop doc rather than duplicating it.
    const stopId = `stop-from-${recommendationId}`;
    const stopRef = db().collection(`trips/${tripId}/stops`).doc(stopId);
    const existingStop = await stopRef.get();
    if (existingStop.exists) return; // already created — nothing to do

    const offer = after.recommendation as Record<string, unknown> | undefined;
    if (!offer) return;
    // They may have taken one of the alternatives instead.
    const alternative = (offer.alternatives as Array<Record<string, unknown>> | undefined)?.find((a) => a.placeId === after.chosenPlaceId && a.lat != null);
    const rec = alternative ?? offer;

    const relatedStopIds = (after.relatedStopIds as string[] | undefined) ?? [];
    if (relatedStopIds.length < 2) return;
    const [prevStopId, nextStopId] = relatedStopIds;

    const [prevSnap, nextSnap, prefsSnap, tripSnap] = await Promise.all([
      db().collection(`trips/${tripId}/stops`).doc(prevStopId).get(),
      db().collection(`trips/${tripId}/stops`).doc(nextStopId).get(),
      db().collection(`trips/${tripId}/preferences`).get(),
      db().collection("trips").doc(tripId).get(),
    ]);
    const prev = prevSnap.data();
    const next = nextSnap.data();
    const confirmedPreferences = prefsSnap.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));
    const budgetPerPerson = dailyBudget(tripSnap.data()?.settings, confirmedPreferences);
    if (!prev || !next) {
      logger.warn("onRecommendationAccepted: related stops missing", { tripId, recommendationId });
      return;
    }

    const prevEnd = toJsDate(prev.endTime) ?? new Date();
    const nextStart = toJsDate(next.startTime) ?? new Date();
    const detourMinutes = Number(rec.detourMinutes ?? 0);
    // Sunset stops are short and timed for the sunset itself; others use the visit length the gap was checked for.
    const sunset = after.type === "sunset" && typeof rec.sunsetAt === "string" ? new Date(rec.sunsetAt) : null;
    const slot = {
      prevEnd,
      nextStart,
      toMinutes: Number(rec.toMinutes ?? Math.ceil(detourMinutes / 2)),
      fromMinutes: Number(rec.fromMinutes ?? Math.ceil(detourMinutes / 2)),
      visitMinutes: after.type === "sunset" ? SUNSET_STOP_MINUTES : Number(rec.visitMinutes ?? 45),
      bufferMinutes: config.defaultTransitionBufferMinutes,
    };
    let { startTime, endTime } = slotInGap(slot);
    if (sunset) {
      const latest = nextStart.getTime() - (slot.fromMinutes + slot.bufferMinutes + slot.visitMinutes) * 60000;
      const ideal = Math.min(sunset.getTime() - 15 * 60000, latest);
      if (ideal > startTime.getTime()) {
        startTime = new Date(ideal);
        endTime = new Date(ideal + slot.visitMinutes * 60000);
      }
    }

    const rating = rec.rating != null ? Number(rec.rating) : null;
    const reviewCount = rec.reviewCount != null ? Number(rec.reviewCount) : null;
    const category = String(rec.category ?? "activity");

    // This is the standalone, displayed-on-the-stop "Tether Fit Score" from
    // SPEC.md Section 15 (Q = 0.45R + 0.25V + 0.15S + 0.15F) — distinct from
    // the Section 12.3 gap-fill *selection* scoring in gapFillAnalysis.ts,
    // which intentionally keeps reviewConfidence/preferenceFit as separate
    // top-level weighted terms so they aren't double-counted against a
    // pre-blended quality figure (see that file's header comment). Here,
    // by contrast, we want the single blended score for display, so
    // getQualityScore is the correct function to call.
    const preferenceFit = getPreferenceFitScore({
      categories: [category],
      confirmedPreferences,
      estimatedCostPerPerson: rec.costPerPerson != null ? Number(rec.costPerPerson) : null,
      budgetPerPerson,
      startTime,
      timeZone: tripSnap.data()?.timeZone ?? DEFAULT_TIME_ZONE,
    });
    const qualityScore = getQualityScore({ rating, reviewCount, preferenceFit });

    const newStop: Omit<TripStop, "id"> = {
      placeId: String(rec.placeId ?? recommendationId),
      name: String(rec.name ?? "Recommended stop"),
      category: mapToStopCategory([category]),
      kinds: (rec.kinds as string[] | undefined) ?? [category],
      lat: rec.lat != null ? Number(rec.lat) : prev.lat,
      lng: rec.lng != null ? Number(rec.lng) : prev.lng,
      day: prev.day,
      startTime,
      endTime,
      estimatedCostPerPerson: rec.costPerPerson != null ? Number(rec.costPerPerson) : null,
      transportFromPrevious: null, // worked out by checkNeighborConflicts as soon as this is saved
      quality: {
        provider: rec.providerAttribution === "Google Places" ? "google" : "mock",
        rating,
        reviewCount,
        reviewConfidence: null,
        qualityScore,
        priceLevel: null,
        providerAttribution: typeof rec.providerAttribution === "string" ? rec.providerAttribution : null,
        providerUrl: typeof rec.providerUrl === "string" ? rec.providerUrl : null,
      },
      fitReasons: alternative ? ((alternative.reasons as string[] | undefined) ?? []) : ((after.explanation as string[] | undefined) ?? []).slice(1),
      status: "proposed",
      createdBy: "thirdFriend",
      planVersion: (after.planVersion as number | undefined) ?? 1,
      createdAt: FieldValue.serverTimestamp() as unknown as Date,
      updatedAt: FieldValue.serverTimestamp() as unknown as Date,
    };

    // The onward hop starts somewhere new: let it be walked again if it's now close.
    if (next.transportFromPrevious?.mode === "transit") await nextSnap.ref.update({ transportFromPrevious: null });
    await stopRef.set(newStop);
    await bumpPlanVersion(tripId);
    await postAgentMessage(
      tripId,
      `accept-rec-${recommendationId}`,
      () =>
        withOptionalGrokCommentary({
          eventType: "recommendation_accepted",
          facts: { placeName: newStop.name },
          templateFallback: recommendationAcceptedMessage({
            placeName: newStop.name,
            idempotencyKey: recommendationId,
          }),
        }),
      { relatedStopId: stopId },
    );
    // Creating the stop above fires checkNeighborConflicts (Section 12.2/
    // 12.5) automatically — no need to invoke it manually here.
  },
);
