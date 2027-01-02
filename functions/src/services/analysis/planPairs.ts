import type { TripStop, TripConflict, TripRecommendation } from "../../types/tripTypes";
export function getAdjacentPairs(stops: TripStop[]): Array<[TripStop, TripStop]> {
  const sorted = stops.filter((s) => s.status !== "rejected").sort((a, b) => a.day - b.day || a.startTime.getTime() - b.startTime.getTime() || a.id.localeCompare(b.id));
  const pairs: Array<[TripStop, TripStop]> = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i - 1].day === sorted[i].day) pairs.push([sorted[i - 1], sorted[i]]);
  return pairs;
}
function adjacentKeys(stops: TripStop[]): Set<string> {
  return new Set(getAdjacentPairs(stops).map(([a, b]) => JSON.stringify([a.id, b.id].sort())));
}
function isPair(ids: string[], keys: Set<string>): boolean {
  return ids.length === 2 && keys.has(JSON.stringify([...ids].sort()));
}
export function findStaleConflictIds(conflicts: TripConflict[], stops: TripStop[]): string[] {
  const keys = adjacentKeys(stops);
  return conflicts.filter((c) => !c.resolved && c.affectedStopIds.length === 2 && !isPair(c.affectedStopIds, keys)).map((c) => c.id);
}
export function findStaleRecommendationIds(recommendations: TripRecommendation[], stops: TripStop[]): string[] {
  const keys = adjacentKeys(stops);
  return recommendations.filter((r) => r.status === "active" && ["gap_fill", "sunset"].includes(r.type) && !isPair(r.relatedStopIds, keys)).map((r) => r.id);
}

export function getAffectedPairs(stops: TripStop[], before: TripStop | null, changedId: string): Array<[TripStop, TripStop]> {
  const oldStops = stops.filter((s) => s.id !== changedId);
  if (before) oldStops.push(before);
  const oldKeys = new Set(getAdjacentPairs(oldStops).map(([a, b]) => JSON.stringify([a.id, b.id])));
  return getAdjacentPairs(stops).filter(([a, b]) => a.id === changedId || b.id === changedId || !oldKeys.has(JSON.stringify([a.id, b.id])));
}

export function onlyTransportChanged(before: Record<string, unknown>, after: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].every((key) => key === "transportFromPrevious" || JSON.stringify(before[key]) === JSON.stringify(after[key]));
}
