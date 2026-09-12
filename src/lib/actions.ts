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
 * All writes go straight to real Firestore — a live project, or the local
 * Firestore emulator in dev (see src/lib/firebase.ts). "Demo mode" only
 * mocks server-side AI/Places/Routing/Sunset providers (Section 18); it
 * never substitutes a client-local store for Firestore, since every write
 * needs to reach every other connected trip member via onSnapshot.
 */
import { arrayUnion, setDoc, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";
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
  await updateDoc(preferenceDoc(tripId, preferenceId), {
    status: "confirmed",
    confirmedBy: arrayUnion(uid),
    updatedAt: new Date(),
  });
}

export async function dismissPreference(tripId: string, preferenceId: string): Promise<void> {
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
  await setDoc(pollVoteDoc(tripId, pollId, uid), { uid, optionId, updatedAt: new Date() });
}

export async function acceptRecommendation(tripId: string, recommendationId: string): Promise<void> {
  // Full conflict/budget re-analysis and stop creation on acceptance is a
  // Cloud Function's job (Section 22) — this only flips the client-visible
  // status flag, which is all a trip member is permitted to write.
  await updateDoc(recommendationDoc(tripId, recommendationId), { status: "accepted" });
}

export async function dismissRecommendation(tripId: string, recommendationId: string): Promise<void> {
  await updateDoc(recommendationDoc(tripId, recommendationId), { status: "dismissed" });
}

/**
 * Fires once when a trip room loads (see TripPage.tsx) so the "nearby
 * things to do" browse list starts populating as soon as the destination
 * is known — geocodes on first call, then searches Places. Safe to call
 * repeatedly: the Cloud Function is idempotent (caps total suggestions,
 * skips places already surfaced).
 */
export async function ensureTripSuggestions(tripId: string): Promise<void> {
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
 * drop time (see TripTimeline's pendingDrop flow) — sent verbatim as an
 * ISO string so the server uses exactly the time the member chose instead
 * of guessing one.
 */
export async function addSuggestionToDay(
  tripId: string,
  suggestionId: string,
  day: number,
  uid: string,
  startTime: Date,
): Promise<void> {
  await updateDoc(suggestionDoc(tripId, suggestionId), {
    status: "added",
    requestedDay: day,
    requestedStartTime: startTime.toISOString(),
    requestedByUid: uid,
    updatedAt: new Date(),
  });
}

export async function dismissSuggestion(tripId: string, suggestionId: string): Promise<void> {
  await updateDoc(suggestionDoc(tripId, suggestionId), { status: "dismissed", updatedAt: new Date() });
}

export async function updateStopSchedule(
  tripId: string,
  stopId: string,
  patch: Pick<TripStop, "day" | "startTime" | "endTime">,
): Promise<void> {
  await updateDoc(stopDoc(tripId, stopId), { ...patch, updatedAt: new Date() });
}

/**
 * SPEC.md Section 17: "Trip setting: 'Analyze chat for planning' on/off."
 * Only ever touches the `settings` field — matches firestore.rules'
 * restriction on trip document updates from clients (members may not
 * touch `members`/`ownerId`/`activePlanVersion`).
 */
export async function createTrip(input: {
  name: string;
  destination: string;
  destinationLat?: number | null;
  destinationLng?: number | null;
  startDate: Date;
  endDate: Date;
}): Promise<string> {
  const callable = httpsCallable<
    {
      name: string;
      destination: string;
      destinationLat: number | null;
      destinationLng: number | null;
      startDate: string;
      endDate: string;
    },
    { tripId: string }
  >(functions, "createTrip");
  try {
    const result = await callable({
      name: input.name,
      destination: input.destination,
      destinationLat: input.destinationLat ?? null,
      destinationLng: input.destinationLng ?? null,
      startDate: input.startDate.toISOString(),
      endDate: input.endDate.toISOString(),
    });
    return result.data.tripId;
  } catch (err) {
    const message =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: string }).message)
        : "Could not create the trip.";
    throw new Error(
      message.replace(/^Firebase:\s*/i, "").replace(/^.*?\(\s*functions\/[a-z-]+\s*\)\s*/i, "").trim() ||
        "Could not create the trip.",
    );
  }
}

export async function joinTrip(tripId: string): Promise<void> {
  const callable = httpsCallable<{ tripId: string }, { tripId: string; alreadyMember: boolean }>(
    functions,
    "joinTrip",
  );
  try {
    await callable({ tripId: normalizeTripId(tripId) });
  } catch (err) {
    const message =
      err && typeof err === "object" && "message" in err
        ? String((err as { message: string }).message)
        : "Could not join that trip.";
    throw new Error(message.replace(/^Firebase:\s*/i, "").replace(/^.*?\(\s*functions\/[a-z-]+\s*\)\s*/i, "").trim() || "Could not join that trip.");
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
  entries: Array<{ category: PreferenceCategory; value: string; label: string }>,
): Promise<void> {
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
  await updateDoc(tripDoc(tripId), {
    "settings.pace": pace,
    updatedAt: new Date(),
  });
}

export async function setPrivacyMode(
  tripId: string,
  privacyMode: TripSettings["privacyMode"],
): Promise<void> {
  await updateDoc(tripDoc(tripId), {
    "settings.privacyMode": privacyMode,
    updatedAt: new Date(),
  });
}
