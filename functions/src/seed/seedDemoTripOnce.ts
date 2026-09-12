/**
 * TEMPORARY, ONE-OFF: seeds the NYC Weekend demo trip into whichever
 * project this function is deployed to, then adds a real signed-up user
 * (by email) to trip.members so they can actually open it via Google
 * Sign-In on a live project (the fixture's own members are Auth-emulator
 * placeholder uids that never exist on a live project).
 *
 * Deployed once, invoked once via a shared-secret HTTP request (no
 * end-user auth flow needed for a manual one-time admin action), then
 * deleted — do not leave this exported/deployed.
 */
import { onRequest } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { mockTripBundle } from "./fixtures";

function toTimestamp(value: unknown): unknown {
  if (value instanceof Date) return Timestamp.fromDate(value);
  return value;
}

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

async function deleteCollection(db: ReturnType<typeof getFirestore>, path: string): Promise<void> {
  const snapshot = await db.collection(path).get();
  const batch = db.batch();
  snapshot.docs.forEach((doc) => batch.delete(doc.ref));
  if (snapshot.size > 0) await batch.commit();
}

export const seedDemoTripOnce = onRequest(async (req, res) => {
  const secret = process.env.SEED_ONCE_SECRET;
  if (!secret || req.query.secret !== secret) {
    res.status(403).send("forbidden");
    return;
  }

  const memberEmail = String(req.query.memberEmail ?? "");
  if (!memberEmail) {
    res.status(400).send("memberEmail query param required");
    return;
  }

  const db = getFirestore();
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

  let memberUid: string;
  try {
    const user = await getAuth().getUserByEmail(memberEmail);
    memberUid = user.uid;
  } catch (err) {
    res.status(404).send(`No Auth user found for that email: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }

  const polls_ = await db.collection(`trips/${tripId}/polls`).get();
  for (const poll of polls_.docs) {
    await deleteCollection(db, `trips/${tripId}/polls/${poll.id}/votes`);
  }
  await Promise.all(
    ["messages", "preferences", "polls", "stops", "conflicts", "recommendations", "events"].map((sub) =>
      deleteCollection(db, `trips/${tripId}/${sub}`),
    ),
  );
  await db.collection(`trips/${tripId}/analysis`).doc("current").delete().catch(() => undefined);
  await db.collection("trips").doc(tripId).delete().catch(() => undefined);

  const members = Array.from(new Set([...trip.members, memberUid]));

  await db
    .collection("trips")
    .doc(tripId)
    .set(convertDates({ ...trip, members }));

  for (const message of messages) {
    await db.collection(`trips/${tripId}/messages`).doc(message.id).set(convertDates({ ...message }));
  }
  for (const preference of preferences) {
    await db
      .collection(`trips/${tripId}/preferences`)
      .doc(preference.id)
      .set(convertDates({ ...preference }));
  }
  for (const poll of polls) {
    await db.collection(`trips/${tripId}/polls`).doc(poll.id).set(convertDates({ ...poll }));
    const votes = pollVotes[poll.id] ?? [];
    for (const vote of votes) {
      await db
        .collection(`trips/${tripId}/polls/${poll.id}/votes`)
        .doc(vote.uid)
        .set(convertDates({ ...vote }));
    }
  }
  for (const stop of stops) {
    await db.collection(`trips/${tripId}/stops`).doc(stop.id).set(convertDates({ ...stop }));
  }
  for (const conflict of conflicts) {
    await db.collection(`trips/${tripId}/conflicts`).doc(conflict.id).set(convertDates({ ...conflict }));
  }
  for (const recommendation of recommendations) {
    await db
      .collection(`trips/${tripId}/recommendations`)
      .doc(recommendation.id)
      .set(convertDates({ ...recommendation }));
  }
  await db.collection(`trips/${tripId}/analysis`).doc("current").set(convertDates({ ...analysis }));

  res.status(200).json({ tripId, addedUid: memberUid, memberCount: members.length });
});
