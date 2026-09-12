/**
 * Firestore path helpers + converters for the Tether data model.
 *
 * Firestore paths (must match docs/SPEC.md Section 9 exactly):
 *   trips/{tripId}
 *   trips/{tripId}/messages/{messageId}
 *   trips/{tripId}/preferences/{preferenceId}
 *   trips/{tripId}/polls/{pollId}
 *   trips/{tripId}/polls/{pollId}/votes/{uid}
 *   trips/{tripId}/stops/{stopId}
 *   trips/{tripId}/conflicts/{conflictId}
 *   trips/{tripId}/recommendations/{recommendationId}
 *   trips/{tripId}/analysis/current
 *   trips/{tripId}/events/{eventId}
 *   routeCache/{cacheKey}                 (server-managed only, not read by client)
 *
 * Client code should use the collection()/doc() helpers below rather than
 * hand-writing path strings, so a path typo is a compile error surface
 * instead of a silent runtime bug.
 */
import {
  collection,
  doc,
  type CollectionReference,
  type DocumentReference,
  type DocumentData,
  type FirestoreDataConverter,
  Timestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import type {
  Trip,
  TripMessage,
  TripPreference,
  TripPoll,
  PollVote,
  TripStop,
  TripConflict,
  TripRecommendation,
  TripSuggestion,
  TripAnalysis,
} from "../types/trip";

// ---------------------------------------------------------------------------
// Converter factory — converts Date <-> Firestore Timestamp for any known
// set of date-valued keys on a document type.
// ---------------------------------------------------------------------------

function makeConverter<T extends DocumentData>(dateKeys: Array<keyof T>): FirestoreDataConverter<T> {
  return {
    toFirestore(model: T): DocumentData {
      const out: DocumentData = { ...model };
      for (const key of dateKeys) {
        const value = model[key] as unknown;
        if (value instanceof Date) {
          out[key as string] = Timestamp.fromDate(value);
        }
      }
      return out;
    },
    fromFirestore(snapshot, options): T {
      const data = snapshot.data(options) as DocumentData;
      const out: DocumentData = { ...data, id: snapshot.id };
      for (const key of dateKeys) {
        const value = data[key as string];
        if (value instanceof Timestamp) {
          out[key as string] = value.toDate();
        }
      }
      return out as T;
    },
  };
}

const tripConverter = makeConverter<Trip>(["startDate", "endDate", "createdAt", "updatedAt"]);
const messageConverter = makeConverter<TripMessage>(["createdAt"]);
const preferenceConverter = makeConverter<TripPreference>(["createdAt", "updatedAt"]);
const pollConverter = makeConverter<TripPoll>(["deadline", "createdAt"] as Array<keyof TripPoll>);
const voteConverter = makeConverter<PollVote>(["updatedAt"]);
const stopConverter = makeConverter<TripStop>(["startTime", "endTime", "createdAt", "updatedAt"]);
const conflictConverter = makeConverter<TripConflict>(["createdAt", "updatedAt"]);
const recommendationConverter = makeConverter<TripRecommendation>(["createdAt", "expiresAt"] as Array<
  keyof TripRecommendation
>);
const analysisConverter = makeConverter<TripAnalysis>(["updatedAt"]);
const suggestionConverter = makeConverter<TripSuggestion>(["createdAt", "updatedAt"]);

// ---------------------------------------------------------------------------
// Collection / document reference helpers
// ---------------------------------------------------------------------------

export const tripsCol = (): CollectionReference<Trip> =>
  collection(db, "trips").withConverter(tripConverter);

export const tripDoc = (tripId: string): DocumentReference<Trip> =>
  doc(db, "trips", tripId).withConverter(tripConverter);

export const messagesCol = (tripId: string): CollectionReference<TripMessage> =>
  collection(db, "trips", tripId, "messages").withConverter(messageConverter);

export const messageDoc = (tripId: string, messageId: string): DocumentReference<TripMessage> =>
  doc(db, "trips", tripId, "messages", messageId).withConverter(messageConverter);

export const preferencesCol = (tripId: string): CollectionReference<TripPreference> =>
  collection(db, "trips", tripId, "preferences").withConverter(preferenceConverter);

export const preferenceDoc = (
  tripId: string,
  preferenceId: string,
): DocumentReference<TripPreference> =>
  doc(db, "trips", tripId, "preferences", preferenceId).withConverter(preferenceConverter);

export const pollsCol = (tripId: string): CollectionReference<TripPoll> =>
  collection(db, "trips", tripId, "polls").withConverter(pollConverter);

export const pollDoc = (tripId: string, pollId: string): DocumentReference<TripPoll> =>
  doc(db, "trips", tripId, "polls", pollId).withConverter(pollConverter);

export const pollVotesCol = (tripId: string, pollId: string): CollectionReference<PollVote> =>
  collection(db, "trips", tripId, "polls", pollId, "votes").withConverter(voteConverter);

export const pollVoteDoc = (
  tripId: string,
  pollId: string,
  uid: string,
): DocumentReference<PollVote> =>
  doc(db, "trips", tripId, "polls", pollId, "votes", uid).withConverter(voteConverter);

export const stopsCol = (tripId: string): CollectionReference<TripStop> =>
  collection(db, "trips", tripId, "stops").withConverter(stopConverter);

export const stopDoc = (tripId: string, stopId: string): DocumentReference<TripStop> =>
  doc(db, "trips", tripId, "stops", stopId).withConverter(stopConverter);

export const conflictsCol = (tripId: string): CollectionReference<TripConflict> =>
  collection(db, "trips", tripId, "conflicts").withConverter(conflictConverter);

export const conflictDoc = (tripId: string, conflictId: string): DocumentReference<TripConflict> =>
  doc(db, "trips", tripId, "conflicts", conflictId).withConverter(conflictConverter);

export const recommendationsCol = (tripId: string): CollectionReference<TripRecommendation> =>
  collection(db, "trips", tripId, "recommendations").withConverter(recommendationConverter);

export const recommendationDoc = (
  tripId: string,
  recommendationId: string,
): DocumentReference<TripRecommendation> =>
  doc(db, "trips", tripId, "recommendations", recommendationId).withConverter(recommendationConverter);

export const suggestionsCol = (tripId: string): CollectionReference<TripSuggestion> =>
  collection(db, "trips", tripId, "suggestions").withConverter(suggestionConverter);

export const suggestionDoc = (
  tripId: string,
  suggestionId: string,
): DocumentReference<TripSuggestion> =>
  doc(db, "trips", tripId, "suggestions", suggestionId).withConverter(suggestionConverter);

// Single fixed-id "analysis/current" document per Section 9.
export const analysisDoc = (tripId: string): DocumentReference<TripAnalysis> =>
  doc(db, "trips", tripId, "analysis", "current").withConverter(analysisConverter);

// Optional idempotency / workflow audit trail — server-owned in practice,
// but path is exposed here for completeness/read access if ever needed.
export const eventsCol = (tripId: string): CollectionReference<DocumentData> =>
  collection(db, "trips", tripId, "events");

// Presence heartbeat docs (Phase 5 stretch #7) — client-only, no Cloud
// Function ever reads/writes this, so it's intentionally not part of the
// shared TripX data model in shared/tripTypes.ts. No date-converter needed
// since consumers read lastSeenAt as a raw Timestamp (see
// useTripPresence.ts) rather than converting it to a Date up front.
export const presenceCol = (tripId: string): CollectionReference<DocumentData> =>
  collection(db, "trips", tripId, "presence");

export const presenceDoc = (tripId: string, uid: string): DocumentReference<DocumentData> =>
  doc(db, "trips", tripId, "presence", uid);

/** Signed-in user profile — display name for member chips. */
export const userDoc = (uid: string): DocumentReference<DocumentData> => doc(db, "users", uid);
