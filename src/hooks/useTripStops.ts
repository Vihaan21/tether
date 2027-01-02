import { stopsCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripStop } from "../types/trip";

function sortStops(items: TripStop[]): TripStop[] {
  return [...items].sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    return a.startTime.getTime() - b.startTime.getTime();
  });
}

export function useTripStops(tripId: string | undefined) {
  const result = useTripCollection<TripStop>(tripId, stopsCol, (s) => s.stops);
  return { ...result, data: sortStops(result.data) };
}
