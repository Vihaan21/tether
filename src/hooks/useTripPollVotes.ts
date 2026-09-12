import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { pollVotesCol } from "../lib/firestore";
import type { PollVote } from "../types/trip";

/**
 * Live vote list for a single poll, via a real Firestore listener. Not part
 * of the original suggested hook list in Section 20, but needed to satisfy
 * Section 10.5 (VoteSummary / live vote counts) without recomputing votes
 * inside useTripPolls.
 */
export function useTripPollVotes(tripId: string | undefined, pollId: string | undefined) {
  const [votes, setVotes] = useState<PollVote[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tripId || !pollId) return;

    setLoading(true);
    const unsubscribe = onSnapshot(
      pollVotesCol(tripId, pollId),
      (snapshot) => {
        setVotes(snapshot.docs.map((d) => d.data()));
        setLoading(false);
      },
      () => setLoading(false),
    );
    return () => unsubscribe();
  }, [tripId, pollId]);

  return { votes, loading };
}
