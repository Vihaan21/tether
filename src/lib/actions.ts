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
import {
  messageDoc,
  preferenceDoc,
  pollVoteDoc,
  recommendationDoc,
  stopDoc,
  tripDoc,
} from "./firestore";
import type { TripMessage, TripSettings, TripStop } from "../types/trip";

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
export async function setPrivacyMode(
  tripId: string,
  privacyMode: TripSettings["privacyMode"],
): Promise<void> {
  await updateDoc(tripDoc(tripId), {
    "settings.privacyMode": privacyMode,
    updatedAt: new Date(),
  });
}
