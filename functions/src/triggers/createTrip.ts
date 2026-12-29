import { isValidTimeZone, DEFAULT_TIME_ZONE } from "../utils/dateTime";
/**
 * createTrip — mint a unique, unguessable trip id and write the trip.
 *
 * Clients cannot choose the document id (create is server-only). The id
 * *is* the Firestore document key, so two trips can never share one.
 * Join requires that exact key; there is no trip directory.
 */
import { randomBytes } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../utils/firestoreHelpers";
import { config } from "../config";

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const ID_LENGTH = 8;
const RESERVED_IDS = new Set(["nyc-weekend"]);

function allocateTripId(): string {
  const bytes = randomBytes(ID_LENGTH);
  let id = "";
  for (let i = 0; i < ID_LENGTH; i += 1) {
    id += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return id;
}

function parseDay(value: unknown, field: string): Date {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) {
    throw new HttpsError("invalid-argument", `${field} must be a valid date.`);
  }
  return d;
}

export const createTrip = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in to create a trip.");
  }

  const name = String(request.data?.name ?? "").trim();
  const destination = String(request.data?.destination ?? "").trim();
  if (!name || !destination) {
    throw new HttpsError("invalid-argument", "Name and destination are required.");
  }
  if (name.length > 80 || destination.length > 80) {
    throw new HttpsError("invalid-argument", "Name and destination must be under 80 characters.");
  }

  const timeZone = request.data?.timeZone ?? DEFAULT_TIME_ZONE;
  if (typeof timeZone !== "string" || !isValidTimeZone(timeZone)) {
    throw new HttpsError("invalid-argument", "timeZone must be a valid IANA time zone.");
  }

  const startDate = parseDay(request.data?.startDate, "Start date");
  const endDate = parseDay(request.data?.endDate, "End date");
  if (endDate < startDate) {
    throw new HttpsError("invalid-argument", "End date must be on or after the start date.");
  }

  // Optional — set when the client resolved a place via the Mapbox
  // autocomplete picker, sparing a redundant server-side geocode on first
  // load of the trip room (see geocodeDestination / ensureTripSuggestions).
  // Falls back to null (geocoded lazily) when omitted or malformed.
  const rawLat = request.data?.destinationLat;
  const rawLng = request.data?.destinationLng;
  const destinationLat = typeof rawLat === "number" && Number.isFinite(rawLat) ? rawLat : null;
  const destinationLng = typeof rawLng === "number" && Number.isFinite(rawLng) ? rawLng : null;

  const uid = request.auth.uid;
  const trips = db().collection("trips");

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = allocateTripId();
    if (RESERVED_IDS.has(id)) continue;
    const ref = trips.doc(id);
    const existing = await ref.get();
    if (existing.exists) continue;

    await ref.set({
      id,
      name,
      destination,
      timeZone,
      destinationLat,
      destinationLng,
      startDate,
      endDate,
      ownerId: uid,
      members: [uid],
      settings: {
        currency: "USD",
        budgetPerPerson: null,
        pace: "balanced",
        privacyMode: "chat_analysis_on",
        demoMode: config.demoMode,
      },
      activePlanVersion: 1,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { tripId: id };
  }

  throw new HttpsError("internal", "Could not allocate a unique trip id. Try again.");
});
