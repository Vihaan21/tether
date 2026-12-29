import { preferencesCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripPreference } from "../types/trip";

export function useTripPreferences(tripId: string | undefined) {
  return useTripCollection<TripPreference>(tripId, preferencesCol, (s) => s.preferences);
}
