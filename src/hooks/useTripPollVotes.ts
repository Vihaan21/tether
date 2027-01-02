import { useEffect, useState } from "react";
import { isSandboxTrip } from "../lib/sandbox/store";
import { useSandboxState } from "../lib/sandbox/hooks";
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

  const sandbox = useSandboxState(isSandboxTrip(tripId));

  useEffect(() => {
    if (!tripId || !pollId || isSandboxTrip(tripId)) return;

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

  if (sandbox) return { votes: (pollId && sandbox.pollVotes[pollId]) || [], loading: false };
  return { votes, loading };
}
