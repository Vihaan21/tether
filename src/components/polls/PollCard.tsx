import { Card } from "../ui/Card";
import { Badge } from "../ui/Badge";
import { PollOptionRow } from "./PollOptionRow";
import { VoteSummary } from "./VoteSummary";
import { PollResolutionBanner } from "./PollResolutionBanner";
import { useTripPollVotes } from "../../hooks/useTripPollVotes";
import { votePoll } from "../../lib/actions";
import type { TripPoll } from "../../types/trip";

export function PollCard({
  tripId,
  poll,
  memberIds,
  currentUid,
}: {
  tripId: string;
  poll: TripPoll;
  memberIds: string[];
  currentUid: string;
}) {
  const { votes } = useTripPollVotes(tripId, poll.id);
  const myVote = votes.find((v) => v.uid === currentUid);
  const isOpen = poll.status === "open";

  function countFor(optionId: string): number {
    return votes.filter((v) => v.optionId === optionId).length;
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-primary">{poll.question}</h3>
        <Badge tone={isOpen ? "warning" : "neutral"}>{isOpen ? "Open" : poll.status}</Badge>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        {poll.options.slice(0, 3).map((option) => (
          <PollOptionRow
            key={option.id}
            option={option}
            isRecommended={option.id === poll.recommendedOptionId}
            isSelected={myVote?.optionId === option.id}
            voteCount={countFor(option.id)}
            disabled={!isOpen}
            onSelect={() => void votePoll(tripId, poll.id, currentUid, option.id)}
          />
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between">
        <VoteSummary votes={votes} memberIds={memberIds} />
        {isOpen && !myVote && <span className="text-xs text-primary">Tap an option to vote</span>}
      </div>

      <PollResolutionBanner poll={poll} />
    </Card>
  );
}
