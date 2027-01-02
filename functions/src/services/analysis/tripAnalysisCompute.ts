/**
 * Pure computation of the trips/{tripId}/analysis/current document —
 * docs/SPEC.md Section 12.5 (budget) + the feasibility/preference-summary
 * fields of Section 8's TripAnalysis type.
 *
 * Deterministic arithmetic only — never an LLM (Section 12.5 requirement).
 * Recomputed wholesale from current Firestore state on every stop write, so
 * there is a single writer for this document and no partial-field clobber
 * race between "budget" and "feasibility" (see checkNeighborConflicts.ts,
 * which is the one trigger that calls this).
 */
import { getFeasibilityScore } from "../../utils/scoring";
import type {
  TripAnalysis,
  TripConflict,
  TripMessage,
  TripPoll,
  TripPreference,
  TripStop,
  TripSettings,
} from "../../types/tripTypes";

export function computeBudget(
  stops: TripStop[],
  settings: TripSettings,
  memberCount: number,
  polls: TripPoll[] = [],
  dayCount = 1,
): TripAnalysis["budget"] {
  const activeStops = stops.filter((s) => s.status !== "rejected");
  const estimatedPerPerson = activeStops.reduce((sum, s) => {
    const stopCost = s.estimatedCostPerPerson ?? 0;
    const transportCost = s.transportFromPrevious?.estimatedCostPerPerson ?? 0;
    return sum + stopCost + transportCost;
  }, 0);

  // The cap people state is per day ("under $120 a day"); the plan total covers every day.
  const targetPerPerson =
    settings.budgetPerPerson == null ? null : settings.budgetPerPerson * Math.max(dayCount, 1);
  let status: TripAnalysis["budget"]["status"] = "unknown";
  if (targetPerPerson != null && targetPerPerson > 0) {
    const ratio = estimatedPerPerson / targetPerPerson;
    if (ratio > 1) status = "over";
    else if (ratio >= 0.9) status = "near_limit";
    else status = "under";
  }

  return {
    estimatedTotal: Math.round(estimatedPerPerson * Math.max(memberCount, 1) * 100) / 100,
    estimatedPerPerson: Math.round(estimatedPerPerson * 100) / 100,
    targetPerPerson,
    status,
    correctionSuggestion: status === "over" ? computeBudgetCorrectionSuggestion(polls) : null,
  };
}

/**
 * SPEC.md Section 12.5: "Include a short recommended correction when over
 * budget, such as: 'Swapping the Uber leg to ferry + subway saves about
 * $13/person.'" Deterministic arithmetic only, grounded entirely in real
 * poll option data already in Firestore — never a fabricated number. Only
 * fires when there's an open transport poll with a cheaper recommended
 * option than one of its (real) pricier alternatives; returns null
 * otherwise rather than guessing.
 */
function computeBudgetCorrectionSuggestion(polls: TripPoll[]): string | null {
  const openTransportPoll = polls.find((p) => p.status === "open" && p.category === "transport");
  if (!openTransportPoll) return null;

  const recommended = openTransportPoll.options.find(
    (o) => o.id === openTransportPoll.recommendedOptionId,
  );
  if (!recommended || recommended.costPerPerson == null) return null;

  const pricierAlternative = openTransportPoll.options
    .filter(
      (o) =>
        o.id !== recommended.id && o.costPerPerson != null && o.costPerPerson > recommended.costPerPerson!,
    )
    .sort((a, b) => (b.costPerPerson ?? 0) - (a.costPerPerson ?? 0))[0];
  if (!pricierAlternative) return null;

  const savings =
    Math.round(((pricierAlternative.costPerPerson ?? 0) - recommended.costPerPerson) * 100) / 100;
  if (savings <= 0) return null;

  return `Choosing "${recommended.title}" over "${pricierAlternative.title}" in the open transport poll would save about $${savings}/person.`;
}

export function computeFeasibility(conflicts: TripConflict[]): TripAnalysis["feasibility"] {
  const unresolved = conflicts.filter((c) => !c.resolved);
  return {
    conflictCount: unresolved.length,
    blockingConflictCount: unresolved.filter((c) => c.severity === "blocking").length,
    score: getFeasibilityScore(conflicts),
  };
}

export function computePreferenceSummary(preferences: TripPreference[]): string[] {
  const confirmed = preferences.filter((p) => p.status === "confirmed");
  const seen = new Set<string>();
  const summary: string[] = [];
  for (const pref of confirmed) {
    if (seen.has(pref.label)) continue;
    seen.add(pref.label);
    summary.push(pref.label);
  }
  return summary;
}

export function computeUnresolvedDecisionCount(polls: TripPoll[], conflicts: TripConflict[]): number {
  const openPolls = polls.filter((p) => p.status === "open").length;
  const unresolvedConflicts = conflicts.filter((c) => !c.resolved).length;
  return openPolls + unresolvedConflicts;
}

/**
 * SPEC.md Section 27.2 (Phase 5 stretch #6 — "preference fairness meter"):
 * "Show whether the itinerary serves each person's confirmed interests ...
 * Group balance: 4/4 travelers have at least one high-priority item
 * represented. Do not expose a competitive score between friends; use
 * this only as a gentle completeness check."
 *
 * "Represented" here means the member themselves confirmed at least one
 * interest / transport / constraint preference (they appear in
 * `confirmedBy`). Tracing only via sourceMessageId -> sender would miss
 * the seeded NYC Weekend group: extraction is proposedBy thirdFriend, and
 * several confirmed interests sit at strength 0.6–0.7. A member who never
 * confirmed anything is honestly not represented — this is a completeness
 * check, not a vanity metric.
 *
 * Deliberately returns only an aggregate count + one sentence — never a
 * per-member array — so nothing here can be rendered as a competitive
 * score between friends, per the spec's explicit constraint.
 */
export function computeFairness(
  preferences: TripPreference[],
  messages: TripMessage[],
  members: string[],
): TripAnalysis["fairness"] {
  const senderByMessageId = new Map<string, string>();
  for (const message of messages) {
    if (message.senderId && message.senderId !== "thirdFriend") {
      senderByMessageId.set(message.id, message.senderId);
    }
  }

  const representedMembers = new Set<string>();
  for (const pref of preferences) {
    if (pref.status !== "confirmed") continue;
    if (pref.category === "budget" || pref.category === "pace") continue;
    for (const uid of pref.confirmedBy) {
      if (members.includes(uid)) representedMembers.add(uid);
    }
    // Fallback for a confirmed pref nobody has clicked Confirm on yet
    // (e.g. a seed that marked status confirmed without populating
    // confirmedBy): credit the original speaker if we can identify them.
    if (pref.confirmedBy.length === 0 && pref.sourceMessageId) {
      const senderId = senderByMessageId.get(pref.sourceMessageId);
      if (senderId && members.includes(senderId)) representedMembers.add(senderId);
    }
  }

  const representedCount = representedMembers.size;
  const totalMembers = members.length;
  const summary =
    totalMembers === 0
      ? "Group balance: not enough trip members to check yet."
      : `Group balance: ${representedCount}/${totalMembers} travelers have at least one high-priority item represented.`;

  return { representedCount, totalMembers, summary };
}
