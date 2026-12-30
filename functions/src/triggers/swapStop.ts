/**
 * Swaps one stop for another place at the same time, on request.
 * The client only ever names a place; what gets written is looked up here.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { bumpPlanVersion, db } from "../utils/firestoreHelpers";
import { DEFAULT_TIME_ZONE } from "../utils/dateTime";
import { DRAFT_CATEGORIES } from "../services/analysis/draftPlan";
import { dailyBudget } from "../services/analysis/placeFit";
import { bestSaving, currentFields, swapFields, swapOptions, type SwapInput } from "../services/analysis/swapStop";
import { getPlacesProvider } from "../services/places/providerFactory";
import type { TripPreference, TripStop } from "../types/tripTypes";

const SEARCH_RADIUS_METERS = 3000;
const toDate = (v: unknown): Date => (v instanceof Date ? v : ((v as { toDate?: () => Date })?.toDate?.() ?? new Date(String(v))));

export const swapStop = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const { action, stopId, placeId } = (request.data ?? {}) as { action?: string; stopId?: string; placeId?: string };
  const tripId = String(request.data?.tripId ?? "").trim();
  if (!tripId || tripId.includes("/")) throw new HttpsError("invalid-argument", "tripId is required.");
  const trip = (await db().collection("trips").doc(tripId).get()).data();
  if (!trip) throw new HttpsError("not-found", "Trip not found.");
  if (!Array.isArray(trip.members) || !trip.members.includes(uid)) throw new HttpsError("permission-denied", "Not a member of this trip.");

  const stopsRef = db().collection(`trips/${tripId}/stops`);
  const stops = (await stopsRef.get()).docs.map((d) => {
    const s = d.data() as TripStop & { swappedFrom?: unknown };
    return { ...s, id: d.id, startTime: toDate(s.startTime), endTime: toDate(s.endTime) };
  });
  const stop = stops.find((s) => s.id === stopId && s.status !== "rejected");
  if (action !== "saving" && !stop) throw new HttpsError("not-found", "That stop isn't in the plan any more.");

  /** The hop after this stop starts somewhere new, so let it be walked again if it's now close. */
  const replace = async (fields: Record<string, unknown>) => {
    const next = stops
      .filter((s) => s.day === stop!.day && s.status !== "rejected" && s.startTime > stop!.startTime)
      .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())[0];
    const batch = db().batch();
    if (next?.transportFromPrevious?.mode === "transit") batch.update(stopsRef.doc(next.id), { transportFromPrevious: null });
    batch.update(stopsRef.doc(stop!.id), { ...fields, transportFromPrevious: null, updatedAt: FieldValue.serverTimestamp() });
    await batch.commit();
    await bumpPlanVersion(tripId);
  };

  if (action === "undo") {
    const before = stop!.swappedFrom as ReturnType<typeof currentFields> | null | undefined;
    if (!before) throw new HttpsError("failed-precondition", "There's nothing to undo.");
    await replace({ ...before, swappedFrom: null, swappedAt: null });
    return { ok: true };
  }

  const preferences = (await db().collection(`trips/${tripId}/preferences`).get()).docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));
  const hardConstraints = preferences.filter((p) => p.category === "constraint" && p.status === "confirmed").map((p) => String(p.value));
  const provider = getPlacesProvider();
  const active = stops.filter((s) => s.status !== "rejected");
  const anchor = trip.destinationLat != null && trip.destinationLng != null ? { lat: Number(trip.destinationLat), lng: Number(trip.destinationLng) } : null;
  const center = stop ?? anchor ?? active[0];
  if (!center) return { options: [], saving: null };
  const wanted = stop?.category === "meal" ? ["food"] : DRAFT_CATEGORIES.filter((c) => !stop || c !== "food");
  const found = await Promise.all(
    wanted.map((category) =>
      provider.searchCandidates({ center: { lat: center.lat, lng: center.lng }, anchor, categories: [category], radiusMeters: stop ? SEARCH_RADIUS_METERS : 6000, maxPriceLevel: null, hardConstraints }).catch(() => []),
    ),
  );
  const input: SwapInput = { stops, candidates: found.flat(), preferences, budget: dailyBudget(trip.settings, preferences), timeZone: trip.timeZone ?? DEFAULT_TIME_ZONE };

  if (action === "options") return { options: swapOptions(stop!, input) };
  if (action === "saving") {
    const saving = bestSaving(input, Math.max(1, Number(request.data?.over) || 1));
    return { saving: saving && { stopId: saving.stop.id, option: saving.option } };
  }
  if (action === "apply") {
    const candidates = input.candidates.filter((c) => c.placeId === placeId);
    const option = swapOptions(stop!, { ...input, candidates })[0];
    if (!option) throw new HttpsError("failed-precondition", "That place doesn't fit this time any more.");
    await replace({ ...swapFields(option), swappedFrom: currentFields(stop!), swappedAt: FieldValue.serverTimestamp() });
    return { ok: true };
  }
  throw new HttpsError("invalid-argument", "Unknown action.");
});
