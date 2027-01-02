/**
 * joinTrip — add the signed-in caller to trips/{tripId}.members.
 *
 * Clients cannot update `members` (firestore.rules). Two real accounts
 * joining the same trip (or the seeded NYC Weekend room) have to go
 * through this Admin-SDK callable.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../utils/firestoreHelpers";

const MAX_MEMBERS = 6;

export const joinTrip = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in to join a trip.");
  }

  const tripId = String(request.data?.tripId ?? "")
    .trim()
    .replace(/\s+/g, "")
    .toLowerCase();
  if (!tripId) {
    throw new HttpsError("invalid-argument", "A trip id is required.");
  }

  // Exact document id only — no prefix match, no listing, no fuzzy join.
  const ref = db().collection("trips").doc(tripId);
  const uid = request.auth.uid;
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "Couldn't join that trip. Check the id and try again.");
    const members = (snap.data()?.members as string[] | undefined) ?? [];
    if (members.includes(uid)) return { tripId, alreadyMember: true };
    if (members.length >= MAX_MEMBERS) throw new HttpsError("failed-precondition", "This trip is full (6 travelers).");
    tx.update(ref, { members: FieldValue.arrayUnion(uid), updatedAt: FieldValue.serverTimestamp() });
    return { tripId, alreadyMember: false };
  });
});
