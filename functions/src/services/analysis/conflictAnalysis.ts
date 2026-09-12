/**
 * Neighbor-conflict classification — docs/SPEC.md Section 12.2 step 5.
 *
 * overrun = travelMinutes + buffer - availableGapMinutes (matches the
 * estimatedOverrunMinutes field convention used by the seeded conflict
 * fixture in functions/src/seed/fixtures.ts).
 *
 *  - overrun <= 0            -> feasible, no conflict.
 *  - travel fits in the raw gap but overrun > 0 (buffer alone is the
 *    problem) -> "info": technically possible, tight buffer.
 *  - overrun in (0, 20]       -> "warning": 1-20 minutes over.
 *  - overrun > 20             -> "blocking": more than 20 minutes over.
 */
import type { ConflictSeverity } from "../../types/tripTypes";

export type ConflictClassification = {
  severity: ConflictSeverity;
  overrunMinutes: number;
} | null;

export function classifyConflict(
  travelMinutes: number,
  availableGapMinutes: number,
  bufferMinutes: number,
): ConflictClassification {
  const overrun = travelMinutes + bufferMinutes - availableGapMinutes;
  if (overrun <= 0) return null;

  const travelFitsRawGap = travelMinutes <= availableGapMinutes;
  let severity: ConflictSeverity;
  if (travelFitsRawGap) {
    severity = "info";
  } else if (overrun <= 20) {
    severity = "warning";
  } else {
    severity = "blocking";
  }

  return { severity, overrunMinutes: Math.round(overrun) };
}
