import { conflictsCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripConflict } from "../types/trip";

export function useTripConflicts(tripId: string | undefined) {
  return useTripCollection<TripConflict>(tripId, conflictsCol, (s) => s.conflicts);
}
