/**
 * Client-permitted writes — docs/SPEC.md Section 22.
 *
 * Everything in this file is a write a trip member is allowed to make
 * directly: sending their own message, confirming/dismissing a preference,
 * voting for themselves, accepting/dismissing a recommendation, and
 * updating a stop's schedule via drag. Server-owned writes (agent messages,
 * preference *suggestions*, conflicts, recommendation generation, analysis,
 * poll auto-resolution) are Cloud Functions' job and are never performed
 * here.
 *
 * Real trips write to Firestore. The public demo trip (/trip/demo) has no
 * backend, so its actions go to src/lib/sandbox/engine.ts instead.
 */
import { arrayUnion, setDoc, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";
import * as demo from "./sandbox/engine";
import { isSandboxTrip } from "./sandbox/store";
import {
  messageDoc,
  preferenceDoc,
  pollVoteDoc,
  recommendationDoc,
  stopDoc,
  suggestionDoc,
  tripDoc,
} from "./firestore";
import { normalizeTripId } from "./tripId";
import { fromWallClock, toWallClock } from "./wallClock";
import type { SwapOption } from "../../functions/src/services/analysis/swapStop";
import type { Draft } from "../../functions/src/services/analysis/draftPlan";
import type { PreferenceCategory, TripMessage, TripPreference, TripSettings, TripStop } from "../types/trip";

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function sendChatMessage(
  tripId: string,
  input: { uid: string; name: string; text: string },
): Promise<void> {
  const text = input.text.trim();
  if (!text) return;
  if (isSandboxTrip(tripId)) return demo.sendChatMessage({ ...input, text });

  const message: TripMessage = {
    id: newId("msg"),
    senderId: input.uid,
    senderName: input.name,
    text,
    source: "user",
    createdAt: new Date(),
    relatedStopId: null,
    relatedPollId: null,
    idempotencyKey: null,
    extractedIntentStatus: "pending",
  };

  await setDoc(messageDoc(tripId, message.id), message);
}

export async function confirmPreference(
  tripId: string,
  preferenceId: string,
  uid: string,
): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.setPreference(preferenceId, { status: "confirmed" }, uid);
  await updateDoc(preferenceDoc(tripId, preferenceId), {
    status: "confirmed",
    confirmedBy: arrayUnion(uid),
    updatedAt: new Date(),
  });
}

export async function dismissPreference(tripId: string, preferenceId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.setPreference(preferenceId, { status: "dismissed" });
  await updateDoc(preferenceDoc(tripId, preferenceId), {
    status: "dismissed",
    updatedAt: new Date(),
  });
}

export async function votePoll(
  tripId: string,
  pollId: string,
  uid: string,
  optionId: string,
): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.votePoll(pollId, uid, optionId);
  await setDoc(pollVoteDoc(tripId, pollId, uid), { uid, optionId, updatedAt: new Date() });
}

/** Puts a removed or skipped preference back the way it was. */
export async function restorePreference(tripId: string, preference: TripPreference): Promise<void> {
  const { id, status } = preference;
  if (isSandboxTrip(tripId)) return demo.setPreference(id, { status });
  await updateDoc(preferenceDoc(tripId, id), { status, updatedAt: new Date() });
}

/** Accepts the suggestion, or one of the alternatives it came with. */
export async function acceptRecommendation(tripId: string, recommendationId: string, chosenPlaceId?: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.decideRecommendation(recommendationId, "accepted", chosenPlaceId);
  // Full conflict/budget re-analysis and stop creation on acceptance is a
  // Cloud Function's job (Section 22) — this only flips the client-visible
  // status flag, which is all a trip member is permitted to write.
  await updateDoc(recommendationDoc(tripId, recommendationId), {
    status: "accepted",
    ...(chosenPlaceId ? { chosenPlaceId } : {}),
  });
}

export async function dismissRecommendation(tripId: string, recommendationId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.decideRecommendation(recommendationId, "dismissed");
  await updateDoc(recommendationDoc(tripId, recommendationId), { status: "dismissed" });
}

export async function restoreRecommendation(tripId: string, recommendationId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.restoreRecommendation(recommendationId);
  await updateDoc(recommendationDoc(tripId, recommendationId), { status: "active" });
}

/**
 * Fires once when a trip room loads (see TripPage.tsx) so the "nearby
 * things to do" browse list starts populating as soon as the destination
 * is known — geocodes on first call, then searches Places. Safe to call
 * repeatedly: the Cloud Function is idempotent (caps total suggestions,
 * skips places already surfaced).
 */
export async function ensureTripSuggestions(tripId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.openRoom();
  const callable = httpsCallable<{ tripId: string }, { created: number }>(
    functions,
    "ensureTripSuggestions",
  );
  try {
    await callable({ tripId });
  } catch {
    // Best-effort — an empty suggestions list is a fine degraded state,
    // not worth surfacing an error for.
  }
}

/**
 * Dropping (or otherwise choosing) a nearby suggestion onto a day. Only
 * flips status + records which day/who/when, matching firestore.rules —
 * the Cloud Function (onSuggestionAddedToPlan) creates the actual stop.
 *
 * startTime is the instant the member picked in the time-picker shown at
 * drop time (see PlanBoard) — sent verbatim as an
 * ISO string so the server uses exactly the time the member chose instead
 * of guessing one.
 */
export async function addSuggestionToDay(
  tripId: string,
  suggestionId: string,
  day: number,
  uid: string,
  startTime: Date,
  timeZone?: string,
): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.addSuggestion(suggestionId, day, uid, startTime);
  await updateDoc(suggestionDoc(tripId, suggestionId), {
    status: "added",
    requestedDay: day,
    requestedStartTime: fromWallClock(startTime, timeZone).toISOString(),
    requestedByUid: uid,
    updatedAt: new Date(),
  });
}

export async function dismissSuggestion(tripId: string, suggestionId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.dismissSuggestion(suggestionId);
  await updateDoc(suggestionDoc(tripId, suggestionId), { status: "dismissed", updatedAt: new Date() });
}

export async function restoreSuggestion(tripId: string, suggestionId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.restoreSuggestion(suggestionId);
  await updateDoc(suggestionDoc(tripId, suggestionId), { status: "active", updatedAt: new Date() });
}

/**
 * Takes a stop out of the plan, or puts it back. Removed stops are kept as
 * "rejected" so Undo works and Tether knows not to suggest the place again.
 */
export async function setStopStatus(tripId: string, stopId: string, status: TripStop["status"]): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.setStopStatus(stopId, status);
  await updateDoc(stopDoc(tripId, stopId), { status, updatedAt: new Date() });
}

export async function updateStopSchedule(
  tripId: string,
  stopId: string,
  patch: Pick<TripStop, "day" | "startTime" | "endTime">,
  timeZone?: string,
): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.updateStopSchedule(stopId, patch);
  await updateDoc(stopDoc(tripId, stopId), {
    day: patch.day,
    startTime: fromWallClock(patch.startTime, timeZone),
    endTime: fromWallClock(patch.endTime, timeZone),
    updatedAt: new Date(),
  });
}

/** Firebase prefixes callable errors with SDK noise; keep only the sentence the server wrote. */
function callableError(err: unknown, fallback: string): Error {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  if (code === "functions/internal" || code === "functions/unavailable") {
    return new Error("Tether's server isn't responding. Try again in a moment.");
  }
  const message = err instanceof Error ? err.message : "";
  return new Error(message.replace(/^Firebase:\s*/i, "").replace(/\(functions\/[a-z-]+\)\.?/i, "").trim() || fallback);
}

export async function createTrip(input: {
  name: string;
  destination: string;
  destinationLat?: number | null;
  destinationLng?: number | null;
  timeZone: string;
  startDate: Date;
  endDate: Date;
}): Promise<string> {
  const callable = httpsCallable<
    {
      name: string;
      destination: string;
      destinationLat: number | null;
      destinationLng: number | null;
      timeZone: string;
      startDate: string;
      endDate: string;
    },
    { tripId: string }
  >(functions, "createTrip");
  const { timeZone } = input;
  try {
    const result = await callable({
      name: input.name,
      destination: input.destination,
      destinationLat: input.destinationLat ?? null,
      destinationLng: input.destinationLng ?? null,
      timeZone,
      startDate: fromWallClock(input.startDate, timeZone).toISOString(),
      endDate: fromWallClock(input.endDate, timeZone).toISOString(),
    });
    return result.data.tripId;
  } catch (err) {
    throw callableError(err, "Couldn't create the trip. Try again.");
  }
}

async function callSwap<T>(input: Record<string, unknown>): Promise<T> {
  try {
    return (await httpsCallable<Record<string, unknown>, T>(functions, "swapStop")(input)).data;
  } catch (err) {
    throw callableError(err, "Couldn't look for a swap. Try again.");
  }
}

/** Places that fit this stop's time without moving anything else. */
export async function findSwaps(tripId: string, stopId: string): Promise<SwapOption[]> {
  if (isSandboxTrip(tripId)) return demo.findSwaps(stopId);
  return (await callSwap<{ options: SwapOption[] }>({ tripId, action: "options", stopId })).options;
}

/** The swap that best gets an over-budget plan back under. */
export async function findSaving(tripId: string, over: number): Promise<{ stopId: string; option: SwapOption } | null> {
  if (isSandboxTrip(tripId)) return demo.findSaving(over);
  return (await callSwap<{ saving: { stopId: string; option: SwapOption } | null }>({ tripId, action: "saving", over })).saving;
}

export async function swapStop(tripId: string, stopId: string, option: SwapOption): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.swapStop(stopId, option);
  await callSwap({ tripId, action: "apply", stopId, placeId: option.placeId });
}

export async function undoSwap(tripId: string, stopId: string): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.swapStop(stopId, null);
  await callSwap({ tripId, action: "undo", stopId });
}

export type DraftOffer = { draftId: string; drafts: Draft[] };

async function callDraft<T>(input: Record<string, unknown>): Promise<T> {
  try {
    return (await httpsCallable<Record<string, unknown>, T>(functions, "draftTrip")(input)).data;
  } catch (err) {
    throw callableError(err, "Couldn't draft a plan. Try again.");
  }
}

/** Asks for plans for the empty days. Nothing changes until applyDraft. */
export async function proposeDrafts(tripId: string, timeZone?: string): Promise<DraftOffer> {
  if (isSandboxTrip(tripId)) return { draftId: "", drafts: await demo.proposeDrafts() };
  const offer = await callDraft<DraftOffer>({ tripId, action: "propose" });
  const local = (d: Date) => toWallClock(new Date(d), timeZone);
  return { ...offer, drafts: offer.drafts.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s, startTime: local(s.startTime), endTime: local(s.endTime) })) })) };
}

/** Adds the chosen draft. Resolves to a function that takes it out again. */
export async function applyDraft(tripId: string, uid: string, offer: DraftOffer, draft: Draft): Promise<() => Promise<void>> {
  if (isSandboxTrip(tripId)) {
    const id = demo.applyDraft(draft, uid);
    return async () => demo.undoDraft(id);
  }
  const { draftId } = offer;
  await callDraft({ tripId, action: "apply", draftId, style: draft.style });
  return async () => void (await callDraft({ tripId, action: "undo", draftId }));
}

export async function joinTrip(tripId: string): Promise<void> {
  const callable = httpsCallable<{ tripId: string }, { tripId: string; alreadyMember: boolean }>(
    functions,
    "joinTrip",
  );
  try {
    await callable({ tripId: normalizeTripId(tripId) });
  } catch (err) {
    throw callableError(err, "Couldn't join that trip. Check the code and try again.");
  }
}

/**
 * Writes the answers from the trip-creation onboarding questionnaire
 * (TripOnboardingModal: what to do / experience pace / food) as confirmed
 * preferences — same TripPreference shape the extraction Cloud Function
 * writes, just proposed+confirmed by this member directly rather than
 * inferred from chat. firestore.rules allows this: preference `create` is
 * permitted for any trip member as long as `proposedBy` is their own uid;
 * only *editing an existing* preference's substance is server-only.
 * ensureTripSuggestions (fired on trip-room mount) reads these to narrow
 * which place categories it searches — see suggestionsAnalysis.ts's
 * deriveSearchCategories.
 */
export async function saveOnboardingPreferences(
  tripId: string,
  uid: string,
  entries: Array<{ category: PreferenceCategory; value: string | number; label: string }>,
): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.addPreferences(uid, entries);
  const now = new Date();
  await Promise.all(
    entries.map((entry) => {
      const pref: TripPreference = {
        id: newId("pref"),
        category: entry.category,
        value: entry.value,
        label: entry.label,
        strength: 1,
        sourceMessageId: null,
        proposedBy: uid,
        confirmedBy: [uid],
        status: "confirmed",
        createdAt: now,
        updatedAt: now,
      };
      return setDoc(preferenceDoc(tripId, pref.id), pref);
    }),
  );
}

export async function setTripPace(tripId: string, pace: TripSettings["pace"]): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.updateSettings({ pace });
  await updateDoc(tripDoc(tripId), {
    "settings.pace": pace,
    updatedAt: new Date(),
  });
}

export async function setPrivacyMode(
  tripId: string,
  privacyMode: TripSettings["privacyMode"],
): Promise<void> {
  if (isSandboxTrip(tripId)) return demo.updateSettings({ privacyMode });
  await updateDoc(tripDoc(tripId), {
    "settings.privacyMode": privacyMode,
    updatedAt: new Date(),
  });
}
