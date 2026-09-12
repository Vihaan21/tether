/**
 * createDecisionPoll — docs/SPEC.md Section 12.4.
 *
 * Exports two triggers that together own the decision-poll lifecycle:
 *  - createDecisionPoll: creates a poll when confirmed preferences reveal a
 *    materially-different-transport-options tradeoff (one of the four
 *    trigger conditions in Section 12.4 — the others (close-scoring
 *    activities, a finalization blocker) are not implemented in this MVP
 *    pass; transport is the one the seeded demo script exercises).
 *  - resolvePollOnVote: resolves a poll via simple majority once enough
 *    votes are in, or via tie-break-to-recommended once every current
 *    member has voted and it's still tied.
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { db, postAgentMessage } from "../utils/firestoreHelpers";
import { pollCreatedMessage, pollResolvedMessage } from "../services/commentary/thirdFriendMessages";
import { withOptionalGrokCommentary } from "../services/commentary/grokCommentary";
import { writeAnalysis } from "./calculateBudgetSummary";
import type { TripPoll } from "../types/tripTypes";

// Transport preference values that represent materially different modes —
// used only to detect "the group is split" (Section 12.4 trigger
// condition), never to infer anything about the members themselves.
const TRANSPORT_MODE_GROUPS = ["uber", "cheaper_scenic", "ferry", "rental_car", "bike"];

const STANDARD_TRANSPORT_POLL: Omit<TripPoll, "id" | "createdAt"> = {
  question: "How should the group get between today's stops?",
  category: "transport",
  options: [
    {
      id: "opt-ferry-subway",
      title: "Ferry + subway",
      subtitle: "Scenic and budget-friendly",
      costPerPerson: 14,
      durationMinutes: 48,
      impact: { budget: "lower", schedule: "neutral", experience: "Scenic waterfront views" },
      rationale: ["Matches the group's ferry preference", "Keeps the day on schedule"],
      isBlocked: false,
      blockReason: null,
    },
    {
      id: "opt-uber-xl",
      title: "Uber XL",
      subtitle: "Fastest",
      costPerPerson: 27,
      durationMinutes: 35,
      impact: { budget: "higher", schedule: "saves_time", experience: "Direct and convenient" },
      rationale: ["Saves time over ferry + subway", "Raises the day's projected cost"],
      isBlocked: false,
      blockReason: null,
    },
    {
      id: "opt-rental-car",
      title: "Rental car",
      subtitle: "Flexible",
      costPerPerson: 41,
      durationMinutes: 50,
      impact: { budget: "higher", schedule: "neutral", experience: "Flexible but parking-limited" },
      rationale: ["Most expensive option", "Parking reduces overall value in the city"],
      isBlocked: false,
      blockReason: null,
    },
  ],
  recommendedOptionId: "opt-ferry-subway",
  deadline: null,
  status: "open",
  resolutionOptionId: null,
  createdBy: "thirdFriend",
};

export const createDecisionPoll = onDocumentWritten(
  "trips/{tripId}/preferences/{preferenceId}",
  async (event) => {
    const tripId = (event.params as { tripId: string }).tripId;
    const after = event.data?.after;
    if (!after?.exists) return;
    const pref = after.data();
    if (!pref || pref.category !== "transport" || pref.status !== "confirmed") return;

    const prefsSnap = await db()
      .collection(`trips/${tripId}/preferences`)
      .where("category", "==", "transport")
      .where("status", "==", "confirmed")
      .get();

    const confirmedValues = new Set(
      prefsSnap.docs
        .map((d) => String(d.data().value).toLowerCase())
        .filter((v) => TRANSPORT_MODE_GROUPS.includes(v)),
    );
    if (confirmedValues.size < 2) return; // no material split yet

    // Idempotent: only one open/resolved transport poll per trip at a time.
    const existingPollsSnap = await db()
      .collection(`trips/${tripId}/polls`)
      .where("category", "==", "transport")
      .get();
    if (!existingPollsSnap.empty) return;

    const pollId = "poll-transport-auto";
    await db()
      .collection(`trips/${tripId}/polls`)
      .doc(pollId)
      .set({ ...STANDARD_TRANSPORT_POLL, createdAt: FieldValue.serverTimestamp() });

    await postAgentMessage(
      tripId,
      `${pollId}-created`,
      () =>
        withOptionalGrokCommentary({
          eventType: "poll_created",
          facts: { question: STANDARD_TRANSPORT_POLL.question, recommendedTitle: "ferry + subway" },
          templateFallback: pollCreatedMessage({
            question: STANDARD_TRANSPORT_POLL.question,
            recommendedTitle: "ferry + subway",
            idempotencyKey: pollId,
          }),
        }),
      { relatedPollId: pollId },
    );

    await writeAnalysis(tripId);
  },
);

export const resolvePollOnVote = onDocumentWritten(
  "trips/{tripId}/polls/{pollId}/votes/{uid}",
  async (event) => {
    const { tripId, pollId } = event.params as { tripId: string; pollId: string };

    const pollRef = db().collection(`trips/${tripId}/polls`).doc(pollId);
    const [pollSnap, tripSnap, votesSnap] = await Promise.all([
      pollRef.get(),
      db().collection("trips").doc(tripId).get(),
      db().collection(`trips/${tripId}/polls/${pollId}/votes`).get(),
    ]);
    const poll = pollSnap.data() as TripPoll | undefined;
    const trip = tripSnap.data();
    if (!poll || !trip || poll.status !== "open") return;

    const members: string[] = Array.isArray(trip.members) ? trip.members : [];
    const tally = new Map<string, number>();
    for (const doc of votesSnap.docs) {
      const optionId = doc.data().optionId as string;
      tally.set(optionId, (tally.get(optionId) ?? 0) + 1);
    }

    const majorityThreshold = Math.floor(members.length / 2) + 1;
    let winningOptionId: string | null = null;
    for (const [optionId, count] of tally) {
      if (count >= majorityThreshold) {
        winningOptionId = optionId;
        break;
      }
    }

    const totalVotes = votesSnap.size;
    const allMembersVoted = members.length > 0 && totalVotes >= members.length;

    if (!winningOptionId && allMembersVoted) {
      // Tie at full turnout — tie-break to the recommended option unless a
      // hard constraint blocks it (Section 12.4).
      const recommended = poll.options.find((o) => o.id === poll.recommendedOptionId);
      if (recommended && !recommended.isBlocked) {
        winningOptionId = recommended.id;
      }
    }

    if (!winningOptionId && !allMembersVoted) return; // still waiting on votes

    const resolutionOptionId = winningOptionId; // may be null -> unresolved deadlock
    await pollRef.set(
      {
        status: resolutionOptionId ? "resolved" : "expired",
        resolutionOptionId,
      },
      { merge: true },
    );

    const winningOption = resolutionOptionId
      ? poll.options.find((o) => o.id === resolutionOptionId) ?? null
      : null;

    await postAgentMessage(
      tripId,
      `poll-resolved-${pollId}`,
      () =>
        withOptionalGrokCommentary({
          eventType: "poll_resolved",
          facts: { question: poll.question, winningTitle: winningOption?.title ?? null },
          templateFallback: pollResolvedMessage({
            question: poll.question,
            winningTitle: winningOption?.title ?? null,
            idempotencyKey: pollId,
          }),
        }),
      { relatedPollId: pollId },
    );

    await writeAnalysis(tripId);
  },
);
