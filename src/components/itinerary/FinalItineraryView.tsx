import { DayItinerarySection } from "./DayItinerarySection";
import { TripCostSummary } from "./TripCostSummary";
import { UnresolvedItemsBanner } from "./UnresolvedItemsBanner";
import { EmptyState } from "../ui/EmptyState";
import type { Trip, TripAnalysis, TripConflict, TripPoll, TripStop } from "../../types/trip";

export function FinalItineraryView({
  trip,
  stops,
  polls,
  conflicts,
  analysis,
}: {
  trip: Trip;
  stops: TripStop[];
  polls: TripPoll[];
  conflicts: TripConflict[];
  analysis: TripAnalysis | null;
}) {
  const confirmedOrProposed = stops.filter((s) => s.status === "confirmed" || s.status === "proposed");

  if (confirmedOrProposed.length === 0) {
    return (
      <EmptyState
        title="Nothing locked in yet"
        description="Confirm a few stops on the Plan tab and they'll show up here as the final day-by-day itinerary."
      />
    );
  }

  const days = Array.from(new Set(confirmedOrProposed.map((s) => s.day))).sort((a, b) => a - b);
  const openPollCount = polls.filter((p) => p.status === "open").length;
  const unresolvedConflictCount = conflicts.filter((c) => !c.resolved).length;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-text-primary">{trip.name} — Final Itinerary</h2>
        <p className="mt-1 text-sm text-text-secondary">
          {analysis?.preferenceSummary && analysis.preferenceSummary.length > 0
            ? `A day-by-day plan built around ${analysis.preferenceSummary.slice(0, 4).join(", ").toLowerCase()}.`
            : `A day-by-day plan kept within the group's ~${trip.settings.budgetPerPerson ? `$${trip.settings.budgetPerPerson}/day` : "budget"} target.`}
        </p>
        {analysis?.fairness && (
          <p className="mt-1.5 text-xs text-text-muted">{analysis.fairness.summary}</p>
        )}
      </div>

      <UnresolvedItemsBanner openPollCount={openPollCount} unresolvedConflictCount={unresolvedConflictCount} />

      <TripCostSummary budget={analysis?.budget ?? null} />

      <div className="flex flex-col gap-6">
        {days.map((day) => (
          <DayItinerarySection key={day} day={day} stops={confirmedOrProposed.filter((s) => s.day === day)} />
        ))}
      </div>
    </div>
  );
}
