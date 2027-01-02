/**
 * Drafts the trip's empty days on request, applies the draft the member picks,
 * and takes it back out again if they change their mind.
 *
 * The drafts are kept in analysis/draft, which only the server writes, so what
 * gets applied is exactly what was shown and never something a client sent.
 */
import { randomBytes } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { bumpPlanVersion, db, postAgentMessage } from "../utils/firestoreHelpers";
import { atLocalTime, DEFAULT_TIME_ZONE } from "../utils/dateTime";
import { DRAFT_CATEGORIES, draftPlans, type Draft } from "../services/analysis/draftPlan";
import { dailyBudget } from "../services/analysis/placeFit";
import { draftedMessage } from "../services/commentary/thirdFriendMessages";
import { geocodeDestination } from "../services/places/geocode";
import { getPlacesProvider } from "../services/places/providerFactory";
import type { TripPreference, TripStop } from "../types/tripTypes";

const DAY = 86400000;
const MAX_DAYS = 14;
const SEARCH_RADIUS_METERS = 6000;

const toDate = (v: unknown): Date => (v instanceof Date ? v : ((v as { toDate?: () => Date })?.toDate?.() ?? new Date(String(v))));

export const draftTrip = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const tripId = String(request.data?.tripId ?? "").trim();
  if (!tripId || tripId.includes("/")) throw new HttpsError("invalid-argument", "tripId is required.");
  const tripRef = db().collection("trips").doc(tripId);
  const trip = (await tripRef.get()).data();
  if (!trip) throw new HttpsError("not-found", "Trip not found.");
  if (!Array.isArray(trip.members) || !trip.members.includes(uid)) throw new HttpsError("permission-denied", "Not a member of this trip.");

  const stopsRef = db().collection(`trips/${tripId}/stops`);
  const savedRef = db().collection(`trips/${tripId}/analysis`).doc("draft");
  const { action } = request.data ?? {};

  if (action === "undo") {
    const draftId = String(request.data?.draftId ?? "");
    if (!draftId) throw new HttpsError("invalid-argument", "draftId is required.");
    const mine = await stopsRef.where("draftId", "==", draftId).get();
    const batch = db().batch();
    mine.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    await bumpPlanVersion(tripId);
    return { removed: mine.docs.length };
  }

  const stops = (await stopsRef.get()).docs.map((d) => ({ ...(d.data() as TripStop), id: d.id }));
  const planned = stops.filter((s) => s.status !== "rejected");
  const total = Math.max(1, Math.round((toDate(trip.endDate).getTime() - toDate(trip.startDate).getTime()) / DAY) + 1);
  const empty = Array.from({ length: total }, (_, i) => i + 1).filter((day) => !planned.some((s) => s.day === day));

  if (action === "propose") {
    if (empty.length === 0) throw new HttpsError("failed-precondition", "Every day already has a plan.");
    let center = { lat: trip.destinationLat as number, lng: trip.destinationLng as number };
    if (center.lat == null || center.lng == null) {
      const found = await geocodeDestination(String(trip.destination ?? ""));
      if (!found) throw new HttpsError("failed-precondition", "Tether couldn't find this destination on the map.");
      center = { lat: found.lat, lng: found.lng };
    }
    const preferences = (await db().collection(`trips/${tripId}/preferences`).get()).docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));
    const provider = getPlacesProvider();
    const hardConstraints = preferences.filter((p) => p.category === "constraint" && p.status === "confirmed").map((p) => String(p.value));
    const found = await Promise.all(
      DRAFT_CATEGORIES.map((category) =>
        provider.searchCandidates({ center, categories: [category], radiusMeters: SEARCH_RADIUS_METERS, maxPriceLevel: null, hardConstraints }).catch(() => []),
      ),
    );
    const timeZone = (trip.timeZone as string | undefined) ?? DEFAULT_TIME_ZONE;
    const start = toDate(trip.startDate);
    const drafts = draftPlans({
      days: empty.slice(0, MAX_DAYS),
      // Noon-ish anchors keep the calendar day right across clock changes.
      at: (day, minute) => atLocalTime(new Date(start.getTime() + (day - 1) * DAY), Math.floor(minute / 60), minute % 60, timeZone),
      candidates: found.flat(),
      preferences,
      budget: dailyBudget(trip.settings, preferences),
      pace: trip.settings?.pace,
      planned,
      excludePlaceIds: stops.filter((s) => s.status === "rejected").map((s) => s.placeId),
      timeZone,
    });
    if (drafts.length === 0) throw new HttpsError("not-found", "Nothing nearby fits everything the group asked for. Loosen a preference and try again.");
    const draftId = randomBytes(6).toString("hex");
    await savedRef.set({ draftId, drafts, createdBy: uid, createdAt: FieldValue.serverTimestamp() });
    return {
      draftId,
      drafts: drafts.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s, startTime: s.startTime.toISOString(), endTime: s.endTime.toISOString() })) })),
    };
  }

  if (action === "apply") {
    const saved = (await savedRef.get()).data();
    const draft = (saved?.drafts as Draft[] | undefined)?.find((d) => d.style === request.data?.style);
    if (!draft || saved?.draftId !== request.data?.draftId) throw new HttpsError("failed-precondition", "That draft is out of date. Ask for a new one.");
    const days = [...new Set(draft.stops.map((s) => s.day))];
    if (planned.some((s) => s.draftId === saved!.draftId)) return { added: draft.stops.length }; // a double click
    if (days.some((day) => !empty.includes(day))) throw new HttpsError("failed-precondition", "Someone just planned one of those days. Ask for a new draft.");

    const batch = db().batch();
    draft.stops.forEach((s, i) => {
      const { rating, reviewCount, score, reasons, providerAttribution, providerUrl, ...place } = s;
      batch.set(stopsRef.doc(`draft-${saved!.draftId}-${i}`), {
        ...place,
        startTime: toDate(s.startTime),
        endTime: toDate(s.endTime),
        draftId: saved!.draftId,
        transportFromPrevious: null, // worked out by checkNeighborConflicts as soon as this is saved
        quality: { provider: providerAttribution === "Google Places" ? "google" : "mock", rating, reviewCount, reviewConfidence: null, qualityScore: score, priceLevel: null, providerAttribution, providerUrl },
        fitReasons: reasons,
        status: "proposed",
        createdBy: uid,
        planVersion: (trip.activePlanVersion as number | undefined) ?? 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
    await bumpPlanVersion(tripId);
    await postAgentMessage(tripId, `drafted-${saved!.draftId}`, draftedMessage({ days: days.length, stops: draft.stops.length, costPerPerson: draft.costPerPerson, missing: draft.missing }));
    return { added: draft.stops.length };
  }

  throw new HttpsError("invalid-argument", "Unknown action.");
});
