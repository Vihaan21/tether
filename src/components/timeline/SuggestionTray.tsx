import { Sparkles } from "lucide-react";
import { SuggestionCard } from "./SuggestionCard";
import { SkeletonList } from "../ui/Skeleton";
import type { TripSuggestion } from "../../types/trip";

export function SuggestionTray({
  tripId,
  suggestions,
  loading,
}: {
  tripId: string;
  suggestions: TripSuggestion[];
  loading: boolean;
}) {
  const active = suggestions.filter((s) => s.status === "active").sort((a, b) => b.score - a.score);

  if (loading) {
    return <SkeletonList rows={1} />;
  }

  if (active.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1 text-xs font-medium uppercase tracking-wide text-text-muted">
        <Sparkles size={12} aria-hidden="true" />
        Nearby suggestions
      </p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {active.map((suggestion) => (
          <SuggestionCard key={suggestion.id} tripId={tripId} suggestion={suggestion} />
        ))}
      </div>
    </div>
  );
}
