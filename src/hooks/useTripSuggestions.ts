import { suggestionsCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripSuggestion } from "../types/trip";

export function useTripSuggestions(tripId: string | undefined) {
  return useTripCollection<TripSuggestion>(tripId, suggestionsCol, (s) => s.suggestions);
}
