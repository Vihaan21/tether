import { messagesCol } from "../lib/firestore";
import { useTripCollection } from "./useTripCollection";
import type { TripMessage } from "../types/trip";

export function useTripMessages(tripId: string | undefined) {
  return useTripCollection<TripMessage>(tripId, messagesCol, (s) => s.messages, "createdAt");
}
