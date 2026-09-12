import { DEMO_MEMBER_NAMES } from "../../data/mockTripData";
import type { PollVote } from "../../types/trip";

export function VoteSummary({ votes, memberIds }: { votes: PollVote[]; memberIds: string[] }) {
  const votedUids = new Set(votes.map((v) => v.uid));
  const waitingOn = memberIds.filter((uid) => !votedUids.has(uid));

  return (
    <p className="text-xs text-text-muted">
      {votes.length}/{memberIds.length} voted
      {waitingOn.length > 0 && (
        <> · waiting on {waitingOn.map((uid) => DEMO_MEMBER_NAMES[uid] ?? uid).join(", ")}</>
      )}
    </p>
  );
}
