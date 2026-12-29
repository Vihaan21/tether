import { pollsCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripPoll } from "../types/trip";

export function useTripPolls(tripId: string | undefined) {
  return useTripCollection<TripPoll>(tripId, pollsCol, (s) => s.polls);
}
