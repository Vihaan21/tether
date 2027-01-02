import { recommendationsCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripRecommendation } from "../types/trip";

export function useTripRecommendations(tripId: string | undefined) {
  return useTripCollection<TripRecommendation>(tripId, recommendationsCol, (s) => s.recommendations);
}
