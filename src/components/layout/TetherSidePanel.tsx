import { WhatTetherHeardPanel } from "../preferences/WhatTetherHeardPanel";
import { RecommendationCard } from "../recommendations/RecommendationCard";
import { PollCard } from "../polls/PollCard";
import { EmptyState } from "../ui/EmptyState";
import type { TripPoll, TripPreference, TripRecommendation } from "../../types/trip";

export function TetherSidePanel({
  tripId,
  memberIds,
  currentUid,
  preferences,
  preferencesLoading,
  recommendations,
  polls,
}: {
  tripId: string;
  memberIds: string[];
  currentUid: string;
  preferences: TripPreference[];
  preferencesLoading: boolean;
  recommendations: TripRecommendation[];
  polls: TripPoll[];
}) {
  const activeRecommendations = recommendations.filter((r) => r.status === "active");
  const openPolls = polls.filter((p) => p.status === "open");

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-4">
      <section>
        <h2 className="mb-2 text-sm font-semibold text-text-primary">Decision inbox</h2>
        {openPolls.length === 0 && activeRecommendations.length === 0 ? (
          <EmptyState title="Nothing needs a decision right now" />
        ) : (
          <div className="flex flex-col gap-3">
            {openPolls.map((poll) => (
              <PollCard key={poll.id} tripId={tripId} poll={poll} memberIds={memberIds} currentUid={currentUid} />
            ))}
            {activeRecommendations.map((rec) => (
              <RecommendationCard key={rec.id} tripId={tripId} recommendation={rec} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-text-primary">What Tether heard</h2>
        <WhatTetherHeardPanel
          tripId={tripId}
          preferences={preferences}
          loading={preferencesLoading}
          currentUid={currentUid}
        />
      </section>
    </div>
  );
}
