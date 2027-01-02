import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { db, postAgentMessage } from "../utils/firestoreHelpers";
import { pollCreatedMessage, pollResolvedMessage } from "../services/commentary/thirdFriendMessages";
import { withOptionalGrokCommentary } from "../services/commentary/grokCommentary";
import { writeAnalysis } from "./calculateBudgetSummary";
import { rideCap } from "../services/analysis/placeFit";
import { STANDARD_TRANSPORT_POLL, applyRideCap, priceTransportPoll, shouldCreateTransportPoll, resolvePollOutcome, transportModeForOption } from "../services/analysis/transportPoll";
import { getAdjacentPairs } from "../services/analysis/planPairs";
import type { TripPoll, TripPreference, TripStop, PollVote } from "../types/tripTypes";

function date(value: unknown): Date {
  if (value instanceof Date) return value;
  return (value as { toDate?: () => Date })?.toDate?.() ?? new Date(0);
}
function stopsFromDocs(docs: FirebaseFirestore.QueryDocumentSnapshot[]): TripStop[] {
  return docs.map((d) => ({ ...(d.data() as TripStop), id: d.id, startTime: date(d.data().startTime), endTime: date(d.data().endTime) }));
}

export const createDecisionPoll = onDocumentWritten("trips/{tripId}/preferences/{preferenceId}", async (event) => {
  const tripId = event.params.tripId;
  const pref = event.data?.after.data();
  if (!pref || pref.category !== "transport" || pref.status !== "confirmed") return;
  const prefsSnap = await db().collection(`trips/${tripId}/preferences`).get();
  const preferences = prefsSnap.docs.map((d) => d.data() as TripPreference);
  if (!shouldCreateTransportPoll(preferences)) return;
  const pollId = "poll-transport-auto";
  const pollRef = db().collection(`trips/${tripId}/polls`).doc(pollId);
  const created = await db().runTransaction(async (tx) => {
    const [existing, stopsSnap] = await Promise.all([
      tx.get(db().collection(`trips/${tripId}/polls`).where("category", "==", "transport")),
      tx.get(db().collection(`trips/${tripId}/stops`)),
    ]);
    if (!existing.empty) return false;
    const pair = getAdjacentPairs(stopsFromDocs(stopsSnap.docs))[0];
    const quoted = applyRideCap(pair ? priceTransportPoll(STANDARD_TRANSPORT_POLL, pair[0], pair[1]) : STANDARD_TRANSPORT_POLL, rideCap(preferences));
    tx.set(pollRef, { ...quoted, ...(pair ? { relatedStopIds: pair.map((s) => s.id) } : {}), createdAt: FieldValue.serverTimestamp() });
    return true;
  });
  if (!created) return;
  await postAgentMessage(tripId, `${pollId}-created`, () => withOptionalGrokCommentary({
    eventType: "poll_created",
    facts: { question: STANDARD_TRANSPORT_POLL.question, recommendedTitle: "ferry + subway" },
    templateFallback: pollCreatedMessage({ question: STANDARD_TRANSPORT_POLL.question, recommendedTitle: "ferry + subway", idempotencyKey: pollId }),
  }), { relatedPollId: pollId });
  await writeAnalysis(tripId);
});

export const resolvePollOnVote = onDocumentWritten("trips/{tripId}/polls/{pollId}/votes/{uid}", async (event) => {
  const { tripId, pollId } = event.params;
  const tripRef = db().collection("trips").doc(tripId);
  const pollRef = db().collection(`trips/${tripId}/polls`).doc(pollId);
  const resolved = await db().runTransaction(async (tx) => {
    const [pollSnap, tripSnap, votesSnap] = await Promise.all([
      tx.get(pollRef), tx.get(tripRef), tx.get(pollRef.collection("votes")),
    ]);
    const poll = pollSnap.data() as TripPoll | undefined;
    const trip = tripSnap.data();
    if (!poll || !trip || poll.status !== "open") return null;
    const members: string[] = Array.isArray(trip.members) ? trip.members : [];
    const votes = votesSnap.docs.map((d) => ({ ...d.data(), uid: d.id } as PollVote)).filter((v) => members.includes(v.uid));
    const outcome = resolvePollOutcome({ poll: { ...poll, deadline: poll.deadline ? date(poll.deadline) : null }, votes, memberCount: members.length });
    if (outcome.status === "open") return null;
    const mode = poll.category === "transport" ? transportModeForOption(outcome.resolutionOptionId) : null;
    const stopsSnap = mode && poll.relatedStopIds?.length === 2 ? await tx.get(db().collection(`trips/${tripId}/stops`)) : null;
    const pair = stopsSnap ? getAdjacentPairs(stopsFromDocs(stopsSnap.docs)).find(([a, b]) => a.id === poll.relatedStopIds?.[0] && b.id === poll.relatedStopIds?.[1]) : undefined;
    tx.update(pollRef, outcome);
    if (pair && mode) {
      const [prev, next] = pair;
      const option = poll.options.find((o) => o.id === outcome.resolutionOptionId)!;
      tx.update(db().collection(`trips/${tripId}/stops`).doc(next.id), {
        transportFromPrevious: {
          mode, label: `From ${prev.name}`, durationMinutes: option.durationMinutes ?? 0,
          estimatedCostPerPerson: option.costPerPerson ?? null, scenic: mode === "ferry", reliability: "medium",
        },
        planVersion: (trip.activePlanVersion ?? 1) + 1,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(tripRef, { activePlanVersion: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
    }
    return { poll, outcome };
  });
  if (!resolved) return;
  const { poll, outcome } = resolved;
  const winningOption = poll.options.find((o) => o.id === outcome.resolutionOptionId);
  await postAgentMessage(tripId, `poll-resolved-${pollId}`, () => withOptionalGrokCommentary({
    eventType: "poll_resolved", facts: { question: poll.question, winningTitle: winningOption?.title ?? null },
    templateFallback: pollResolvedMessage({ question: poll.question, winningTitle: winningOption?.title ?? null, idempotencyKey: pollId }),
  }), { relatedPollId: pollId });
  await writeAnalysis(tripId);
});
