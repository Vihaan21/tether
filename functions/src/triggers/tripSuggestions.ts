import { atLocalTime, DEFAULT_TIME_ZONE } from "../utils/dateTime";
/**
 * Nearby-suggestions lifecycle:
 *  - ensureTripSuggestions: callable the client fires on trip-room load.
 *    Geocodes the trip's destination on first run (storing lat/lng on the
 *    trip doc) and populates the initial suggestions browse list. A
 *    callable rather than a Firestore trigger on trip create/update so it
 *    also backfills trips created before this feature existed (idempotent
 *    — a no-op once destinationLat/Lng and suggestions already exist).
 *  - onSuggestionAddedToPlan: mirrors onRecommendationAccepted in
 *    generateGapFillRecommendation.ts — once a client flips a suggestion's
 *    status to "added" (the only write a member may make, per
 *    firestore.rules), this creates the actual TripStop server-side.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { db, postAgentMessage, bumpPlanVersion } from "../utils/firestoreHelpers";
import { geocodeDestination } from "../services/places/geocode";
import { populateSuggestionsNearCenter, mapToStopCategory } from "../services/analysis/suggestionsAnalysis";
import { getQualityScore, getPreferenceFitScore } from "../utils/scoring";
import { config } from "../config";
import { dailyBudget } from "../services/analysis/placeFit";
import type { TripPreference, TripStop } from "../types/tripTypes";

function toJsDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate();
  }
  return undefined;
}

export const ensureTripSuggestions = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  const tripId = String(request.data?.tripId ?? "").trim();
  if (!tripId) {
    throw new HttpsError("invalid-argument", "tripId is required.");
  }

  const tripRef = db().collection("trips").doc(tripId);
  const tripSnap = await tripRef.get();
  if (!tripSnap.exists) {
    throw new HttpsError("not-found", "Trip not found.");
  }
  const trip = tripSnap.data()!;
  if (!Array.isArray(trip.members) || !trip.members.includes(request.auth.uid)) {
    throw new HttpsError("permission-denied", "Not a member of this trip.");
  }

  let lat = trip.destinationLat as number | null | undefined;
  let lng = trip.destinationLng as number | null | undefined;
  if (lat == null || lng == null) {
    const geocoded = await geocodeDestination(String(trip.destination ?? ""));
    if (!geocoded) return { created: 0, needsLocation: true };
    lat = geocoded.lat;
    lng = geocoded.lng;
    await tripRef.update({
      destinationLat: lat,
      destinationLng: lng,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  const prefsSnap = await db().collection(`trips/${tripId}/preferences`).get();
  const confirmedPreferences = prefsSnap.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));

  try {
    const created = await populateSuggestionsNearCenter({
      tripId,
      center: { lat, lng },
      sourceStopId: null,
      confirmedPreferences,
      budgetPerPerson: dailyBudget(trip.settings, confirmedPreferences),
    });
    return { created };
  } catch (err) {
    logger.error("ensureTripSuggestions: population failed", {
      tripId,
      error: err instanceof Error ? err.message : String(err),
    });
    // Geocoding (if it ran) already succeeded and was saved above — a
    // places-search failure shouldn't surface as a callable error, since
    // the trip room otherwise works fine with an empty suggestions list.
    return { created: 0 };
  }
});

export const onSuggestionAddedToPlan = onDocumentUpdated(
  "trips/{tripId}/suggestions/{suggestionId}",
  async (event) => {
    const { tripId, suggestionId } = event.params as { tripId: string; suggestionId: string };
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;
    if (before.status === "added" || after.status !== "added") return; // only on the transition, once

    const stopId = `stop-from-suggestion-${suggestionId}`;
    const stopRef = db().collection(`trips/${tripId}/stops`).doc(stopId);
    const existingStop = await stopRef.get();
    if (existingStop.exists) return; // already created — nothing to do

    const tripSnap = await db().collection("trips").doc(tripId).get();
    const trip = tripSnap.data();
    if (!trip) return;

    const totalDays =
      Math.round(
        ((toJsDate(trip.endDate)?.getTime() ?? 0) - (toJsDate(trip.startDate)?.getTime() ?? 0)) /
          86400000,
      ) + 1;
    const day = Math.min(Math.max(1, Number(after.requestedDay ?? 1)), Math.max(1, totalDays));

    const tripStart = toJsDate(trip.startDate) ?? new Date();
    const dayDate = new Date(tripStart);
    dayDate.setDate(dayDate.getDate() + (day - 1));

    const stopsSnap = await db()
      .collection(`trips/${tripId}/stops`)
      .where("day", "==", day)
      .get();
    const dayStops = stopsSnap.docs
      .map((d) => ({ ...(d.data() as TripStop), id: d.id }))
      .filter((s) => s.status !== "rejected");

    // The member picks the time in a time-picker shown at drop time (see
    // TripTimeline's pendingDrop flow) — use it verbatim rather than
    // guessing a slot. Only trips with suggestions added before that
    // picker existed (or a direct write bypassing the client) fall back to
    // auto-placement.
    const requestedStartTimeRaw = after.requestedStartTime;
    const requestedStartTime =
      typeof requestedStartTimeRaw === "string" && !Number.isNaN(Date.parse(requestedStartTimeRaw))
        ? new Date(requestedStartTimeRaw)
        : null;

    let startTime: Date;
    if (requestedStartTime) {
      startTime = requestedStartTime;
    } else if (dayStops.length > 0) {
      const latest = dayStops.reduce((a, b) =>
        (toJsDate(b.endTime)?.getTime() ?? 0) > (toJsDate(a.endTime)?.getTime() ?? 0) ? b : a,
      );
      const latestEnd = toJsDate(latest.endTime) ?? dayDate;
      startTime = new Date(latestEnd.getTime() + config.defaultTransitionBufferMinutes * 60000);
    } else {
      startTime = atLocalTime(dayDate, 10, 0, trip.timeZone ?? DEFAULT_TIME_ZONE);
    }

    // Whichever stop that day ends latest before the chosen start time is
    // the one this stop is arriving from — not necessarily the day's
    // overall latest stop, since the member can drop a suggestion into an
    // earlier gap than where the day currently ends.
    const stopsEndingBefore = dayStops.filter(
      (s) => (toJsDate(s.endTime)?.getTime() ?? 0) <= startTime.getTime(),
    );
    const prevStop =
      stopsEndingBefore.length > 0
        ? stopsEndingBefore.reduce((a, b) =>
            (toJsDate(b.endTime)?.getTime() ?? 0) > (toJsDate(a.endTime)?.getTime() ?? 0) ? b : a,
          )
        : null;
    const prevName = prevStop?.name ?? null;

    const category = String(after.category ?? "activity");
    const stopCategory = mapToStopCategory([category]);
    const estimatedCostPerPerson = after.estimatedCostPerPerson != null ? Number(after.estimatedCostPerPerson) : null;
    const prefsSnap = await db().collection(`trips/${tripId}/preferences`).get();
    const preferences = prefsSnap.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));
    const preferenceFit = getPreferenceFitScore({
      categories: (after.categories as string[] | undefined) ?? [category],
      confirmedPreferences: preferences,
      estimatedCostPerPerson,
      budgetPerPerson: dailyBudget(trip.settings, preferences),
      startTime,
      timeZone: trip.timeZone ?? DEFAULT_TIME_ZONE,
    });
    const rating = after.rating != null ? Number(after.rating) : null;
    const reviewCount = after.reviewCount != null ? Number(after.reviewCount) : null;
    const qualityScore = getQualityScore({ rating, reviewCount, preferenceFit });

    const durationMinutes = stopCategory === "meal" ? 75 : 60;
    const endTime = new Date(startTime.getTime() + durationMinutes * 60000);

    const newStop: Omit<TripStop, "id"> = {
      placeId: String(after.placeId ?? suggestionId),
      name: String(after.name ?? "Suggested stop"),
      category: stopCategory,
      kinds: (after.categories as string[] | undefined) ?? [category],
      lat: Number(after.lat),
      lng: Number(after.lng),
      day,
      startTime,
      endTime,
      estimatedCostPerPerson,
      transportFromPrevious: prevName
        ? {
            mode: "walk",
            label: `From ${prevName}`,
            durationMinutes: config.defaultTransitionBufferMinutes,
            estimatedCostPerPerson: 0,
            reliability: "medium",
            scenic: false,
          }
        : null,
      quality: {
        provider: after.providerAttribution === "Google Places" ? "google" : "mock",
        rating,
        reviewCount,
        reviewConfidence: null,
        qualityScore,
        priceLevel: after.priceLevel != null ? Number(after.priceLevel) : null,
        providerAttribution: (after.providerAttribution as string | undefined) ?? null,
        providerUrl: (after.providerUrl as string | undefined) ?? null,
      },
      fitReasons: ["Added from nearby suggestions"],
      status: "proposed",
      createdBy: (after.requestedByUid as string | undefined) ?? "thirdFriend",
      planVersion: (trip.activePlanVersion as number | undefined) ?? 1,
      createdAt: FieldValue.serverTimestamp() as unknown as Date,
      updatedAt: FieldValue.serverTimestamp() as unknown as Date,
    };

    await stopRef.set(newStop);
    await bumpPlanVersion(tripId);
    await postAgentMessage(
      tripId,
      `add-suggestion-${suggestionId}`,
      `Added ${newStop.name} to the plan.`,
      { relatedStopId: stopId },
    );
    // Creating the stop above fires checkNeighborConflicts, which also
    // expands the suggestions list around this new stop's location.
  },
);
