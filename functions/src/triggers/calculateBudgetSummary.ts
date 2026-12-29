/**
 * calculateBudgetSummary — docs/SPEC.md Section 12.5.
 *
 * Deterministic arithmetic only — never an LLM. Exposed as `writeAnalysis`,
 * a pure-ish (Firestore-reading/writing) function rather than its own
 * Firestore trigger: it is invoked once at the end of the combined stop
 * write pipeline in checkNeighborConflicts.ts (after conflict docs for that
 * write have been committed), so trips/{tripId}/analysis/current has a
 * single writer that recomputes every field (budget + feasibility +
 * preferenceSummary + unresolvedDecisionCount) together on every call —
 * this avoids the multi-writer partial-field clobber race that would occur
 * if separate Cloud Functions independently patched different sub-fields of
 * the same document. It's also called directly after poll resolution
 * (createDecisionPoll.ts) since unresolvedDecisionCount depends on poll
 * state too.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../utils/firestoreHelpers";
import {
  computeBudget,
  computeFairness,
  computeFeasibility,
  computePreferenceSummary,
  computeUnresolvedDecisionCount,
} from "../services/analysis/tripAnalysisCompute";
import { dailyBudget } from "../services/analysis/placeFit";
import type { TripConflict, TripMessage, TripPoll, TripPreference, TripStop } from "../types/tripTypes";

function toJsDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate();
  }
  return undefined;
}

function convertStopDates(data: FirebaseFirestore.DocumentData, id: string): TripStop {
  return {
    ...(data as TripStop),
    id,
    startTime: toJsDate(data.startTime) ?? new Date(0),
    endTime: toJsDate(data.endTime) ?? new Date(0),
  };
}

export async function writeAnalysis(tripId: string): Promise<void> {
  const tripSnap = await db().collection("trips").doc(tripId).get();
  const trip = tripSnap.data();
  if (!trip) return;

  const [stopsSnap, conflictsSnap, prefsSnap, pollsSnap, messagesSnap] = await Promise.all([
    db().collection(`trips/${tripId}/stops`).get(),
    db().collection(`trips/${tripId}/conflicts`).get(),
    db().collection(`trips/${tripId}/preferences`).get(),
    db().collection(`trips/${tripId}/polls`).get(),
    db().collection(`trips/${tripId}/messages`).get(),
  ]);

  const stops = stopsSnap.docs.map((d) => convertStopDates(d.data(), d.id));
  const conflicts = conflictsSnap.docs.map((d) => ({ ...(d.data() as TripConflict), id: d.id }));
  const preferences = prefsSnap.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id }));
  const polls = pollsSnap.docs.map((d) => ({ ...(d.data() as TripPoll), id: d.id }));
  const messages = messagesSnap.docs.map((d) => ({ ...(d.data() as TripMessage), id: d.id }));

  const members: string[] = Array.isArray(trip.members) ? trip.members : [];
  const memberCount = Math.max(members.length, 1);
  const dayMs = 24 * 60 * 60 * 1000;
  const start = toJsDate(trip.startDate);
  const end = toJsDate(trip.endDate);
  const dayCount = start && end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / dayMs) + 1) : 1;

  await db()
    .collection(`trips/${tripId}/analysis`)
    .doc("current")
    .set({
      planVersion: trip.activePlanVersion ?? 1,
      budget: computeBudget(stops, { ...trip.settings, budgetPerPerson: dailyBudget(trip.settings, preferences) }, memberCount, polls, dayCount),
      feasibility: computeFeasibility(conflicts),
      fairness: computeFairness(preferences, messages, members),
      preferenceSummary: computePreferenceSummary(preferences),
      unresolvedDecisionCount: computeUnresolvedDecisionCount(polls, conflicts),
      updatedAt: FieldValue.serverTimestamp(),
    });
}
