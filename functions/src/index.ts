/**
 * Cloud Functions v2 entry point. See docs/SPEC.md Section 12 for the full
 * function list and functions/src/triggers/*.ts for per-function detail.
 */
import { initializeApp, getApps } from "firebase-admin/app";

if (!getApps().length) {
  initializeApp();
}

export { extractPreferencesOnMessageWrite } from "./triggers/extractPreferencesOnMessageWrite";

// Combined stop-analysis pipeline: neighbor conflict-checking (12.2),
// gap-fill scoring (12.3), and the analysis-doc recompute (12.5) all run
// off this one stops/{stopId} trigger — see checkNeighborConflicts.ts's
// header comment for why they're folded together.
export { checkNeighborConflicts, onPreferenceChanged } from "./triggers/checkNeighborConflicts";

// Recommendation-acceptance flow (Section 22): server-side stop creation
// once a client flips a recommendation to "accepted".
export { onRecommendationAccepted } from "./triggers/generateGapFillRecommendation";

// Decision-poll lifecycle (12.4): creation on a detected transport split,
// and majority/tie-break resolution as votes come in.
export { createDecisionPoll, resolvePollOnVote } from "./triggers/createDecisionPoll";

// Membership: clients cannot write `members`; two real accounts join via this.
export { joinTrip } from "./triggers/joinTrip";
export { createTrip } from "./triggers/createTrip";

// Drafts the empty days from confirmed preferences, on request only.
export { draftTrip } from "./triggers/draftTrip";

// Another place for the same time, and the swap that helps an over-budget plan most.
export { swapStop } from "./triggers/swapStop";

// Nearby-suggestions pipeline: populate a browsable "things to do near the
// destination" list once the trip's location is known, and materialize a
// real stop once a member drags one into a day.
export { ensureTripSuggestions, onSuggestionAddedToPlan } from "./triggers/tripSuggestions";
