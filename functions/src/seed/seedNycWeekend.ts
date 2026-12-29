/**
 * Seed script for the "NYC Weekend" demo trip — docs/SPEC.md Section 18/19.
 *
 * Writes the fixture data from src/data/mockTripData.ts (client-side copy;
 * see note below) into Firestore using the exact Section 9 structure:
 *
 *   trips/{tripId}
 *   trips/{tripId}/messages/{messageId}
 *   trips/{tripId}/preferences/{preferenceId}
 *   trips/{tripId}/polls/{pollId}
 *   trips/{tripId}/polls/{pollId}/votes/{uid}
 *   trips/{tripId}/stops/{stopId}
 *   trips/{tripId}/conflicts/{conflictId}
 *   trips/{tripId}/recommendations/{recommendationId}
 *   trips/{tripId}/analysis/current
 *
 * Run (see SEED.md for full instructions):
 *   1. Point at an emulator or real project (see SEED.md).
 *   2. From repo root: `npm run seed`
 *      (this runs functions' build + `node lib/seed/seedNycWeekend.js`)
 *
 * This script is idempotent: it deletes any existing NYC Weekend trip
 * subtree before rewriting it, so it is safe to re-run as a "reset demo
 * data" action.
 *
 * NOTE: This file imports fixture data duplicated at
 * functions/src/seed/fixtures.ts, which mirrors src/data/mockTripData.ts.
 * Keep the two in sync (see the header comment in fixtures.ts) — the
 * client fixture file is the source of truth.
 */
import { initializeApp, getApps, applicationDefault } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { mockTripBundle } from "./fixtures";

if (!getApps().length) {
  // Against the Firestore emulator: set FIRESTORE_EMULATOR_HOST (see
  // SEED.md) and this picks up the emulator automatically.
  // Against a real project: set GOOGLE_APPLICATION_CREDENTIALS to a
  // service-account JSON path, or run via `firebase functions:shell` /
  // an authenticated `gcloud`/`firebase` CLI session.
  initializeApp(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ? { credential: applicationDefault() } : {},
  );
}

const db = getFirestore();

function toTimestamp(value: unknown): unknown {
  if (value instanceof Date) return Timestamp.fromDate(value);
  return value;
}

/** Recursively converts all Date instances in an object/array to Firestore Timestamps. */
function convertDates<T>(value: T): T {
  if (value instanceof Date) return toTimestamp(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => convertDates(v)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = convertDates(v);
    }
    return out as T;
  }
  return value;
}

async function deleteCollection(path: string): Promise<void> {
  const snapshot = await db.collection(path).get();
  const batch = db.batch();
  snapshot.docs.forEach((doc) => batch.delete(doc.ref));
  if (snapshot.size > 0) await batch.commit();
}

async function resetTrip(tripId: string): Promise<void> {
  // Delete poll vote subcollections first (nested under polls).
  const polls = await db.collection(`trips/${tripId}/polls`).get();
  for (const poll of polls.docs) {
    await deleteCollection(`trips/${tripId}/polls/${poll.id}/votes`);
  }
  await Promise.all(
    [
      "messages",
      "preferences",
      "polls",
      "stops",
      "conflicts",
      "recommendations",
      "suggestions",
      "events",
    ].map((sub) => deleteCollection(`trips/${tripId}/${sub}`)),
  );
  await db.collection(`trips/${tripId}/analysis`).doc("current").delete().catch(() => undefined);
  await db.collection("trips").doc(tripId).delete().catch(() => undefined);
}

async function seed(): Promise<void> {
  const {
    trip,
    messages,
    preferences,
    polls,
    pollVotes,
    stops,
    conflicts,
    recommendations,
    analysis,
  } = mockTripBundle;

  const tripId = trip.id;

  console.log(`[seed] Resetting existing "${trip.name}" trip data (if any)...`);
  await resetTrip(tripId);

  console.log(`[seed] Writing trip document trips/${tripId}...`);
  await db
    .collection("trips")
    .doc(tripId)
    // The fixture builds its times in this machine's zone, so record that zone.
    .set(convertDates({ ...trip, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }));

  console.log(`[seed] Writing ${messages.length} messages...`);
  for (const message of messages) {
    await db
      .collection(`trips/${tripId}/messages`)
      .doc(message.id)
      .set(convertDates({ ...message }));
  }

  console.log(`[seed] Writing ${preferences.length} preferences...`);
  for (const preference of preferences) {
    await db
      .collection(`trips/${tripId}/preferences`)
      .doc(preference.id)
      .set(convertDates({ ...preference }));
  }

  console.log(`[seed] Writing ${polls.length} polls (+ votes)...`);
  for (const poll of polls) {
    await db
      .collection(`trips/${tripId}/polls`)
      .doc(poll.id)
      .set(convertDates({ ...poll }));

    const votes = pollVotes[poll.id] ?? [];
    for (const vote of votes) {
      await db
        .collection(`trips/${tripId}/polls/${poll.id}/votes`)
        .doc(vote.uid)
        .set(convertDates({ ...vote }));
    }
  }

  console.log(`[seed] Writing ${stops.length} stops...`);
  for (const stop of stops) {
    await db
      .collection(`trips/${tripId}/stops`)
      .doc(stop.id)
      .set(convertDates({ ...stop }));
  }

  console.log(`[seed] Writing ${conflicts.length} conflicts...`);
  for (const conflict of conflicts) {
    await db
      .collection(`trips/${tripId}/conflicts`)
      .doc(conflict.id)
      .set(convertDates({ ...conflict }));
  }

  console.log(`[seed] Writing ${recommendations.length} recommendations...`);
  for (const recommendation of recommendations) {
    await db
      .collection(`trips/${tripId}/recommendations`)
      .doc(recommendation.id)
      .set(convertDates({ ...recommendation }));
  }

  console.log(`[seed] Writing analysis/current...`);
  await db
    .collection(`trips/${tripId}/analysis`)
    .doc("current")
    .set(convertDates({ ...analysis }));

  console.log(`[seed] Done. Seeded trip "${trip.name}" (${tripId}).`);
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exit(1);
  });
