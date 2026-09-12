import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { TimelineDayColumn } from "./TimelineDayColumn";
import { SuggestionTray } from "./SuggestionTray";
import { PlanEmptyState } from "./PlanEmptyState";
import { TimePickerModal } from "./TimePickerModal";
import { SkeletonList } from "../ui/Skeleton";
import { updateStopSchedule, addSuggestionToDay } from "../../lib/actions";
import type { Trip, TripConflict, TripStop, TripSuggestion } from "../../types/trip";

function withDay(date: Date, tripStartDate: Date, day: number): Date {
  const base = new Date(tripStartDate);
  base.setDate(base.getDate() + (day - 1));
  base.setHours(date.getHours(), date.getMinutes(), 0, 0);
  return base;
}

function tripDayCount(trip: Trip): number {
  const days = Math.round((trip.endDate.getTime() - trip.startDate.getTime()) / 86400000) + 1;
  return Math.max(1, days);
}

function toHhMm(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Sensible starting point for the time picker: right after the day's last
 * stop ends, or 10am if the day has nothing on it yet. The member can
 * always change it — this is only the picker's opening value. */
function defaultStartTimeForDay(stops: TripStop[], day: number, tripStartDate: Date): Date {
  const dayStops = stops.filter((s) => s.day === day && s.status !== "rejected");
  if (dayStops.length === 0) {
    const base = withDay(new Date(0, 0, 0, 10, 0), tripStartDate, day);
    return base;
  }
  const latest = dayStops.reduce((a, b) => (b.endTime.getTime() > a.endTime.getTime() ? b : a));
  return new Date(latest.endTime.getTime() + 15 * 60000);
}

/**
 * Renders stops grouped by day with dnd-kit wired for cross-day dragging,
 * plus a "nearby suggestions" tray members can drag straight onto a day
 * (SuggestionTray/SuggestionCard) — dropping one there hands off to the
 * server (onSuggestionAddedToPlan) to create the actual stop, same
 * single-writer pattern as accepting a recommendation.
 *
 * Day columns are always rendered for the trip's full date range (not just
 * days that already have a stop) so there's always somewhere to drop a
 * suggestion, even before any stop exists yet. Dropping a stop on another
 * day's column writes the new day/time via updateStopSchedule; full
 * travel-time conflict re-checking on drop is a later phase (Cloud
 * Function's job) — dragging here is functional and syncs live, but does
 * not itself run feasibility analysis.
 */
export function TripTimeline({
  tripId,
  trip,
  stops,
  conflicts,
  loading,
  selectedStopId,
  onSelectStop,
  suggestions,
  suggestionsLoading,
  currentUid,
}: {
  tripId: string;
  trip: Trip;
  stops: TripStop[];
  conflicts: TripConflict[];
  loading: boolean;
  selectedStopId: string | null;
  onSelectStop: (stopId: string) => void;
  suggestions: TripSuggestion[];
  suggestionsLoading: boolean;
  currentUid: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const [pendingDrop, setPendingDrop] = useState<{ suggestionId: string; day: number } | null>(null);
  const [pendingEditStop, setPendingEditStop] = useState<TripStop | null>(null);

  if (loading) return <SkeletonList rows={4} />;

  const hasActiveSuggestions = suggestions.some((s) => s.status === "active");
  if (stops.length === 0 && !hasActiveSuggestions && !suggestionsLoading) {
    return <PlanEmptyState />;
  }

  const days = Array.from({ length: tripDayCount(trip) }, (_, i) => i + 1);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const overDayMatch = /^day-(\d+)$/.exec(String(over.id));

    const activeId = String(active.id);
    const suggestionMatch = /^suggestion-(.+)$/.exec(activeId);
    if (suggestionMatch) {
      const targetDay = overDayMatch
        ? Number(overDayMatch[1])
        : stops.find((s) => s.id === over.id)?.day;
      if (targetDay == null) return;
      setPendingDrop({ suggestionId: suggestionMatch[1], day: targetDay });
      return;
    }

    const stop = stops.find((s) => s.id === active.id);
    if (!stop) return;

    const targetDay = overDayMatch
      ? Number(overDayMatch[1])
      : stops.find((s) => s.id === over.id)?.day;

    if (targetDay == null || targetDay === stop.day) return;

    const newStart = withDay(stop.startTime, trip.startDate, targetDay);
    const newEnd = withDay(stop.endTime, trip.startDate, targetDay);
    void updateStopSchedule(tripId, stop.id, { day: targetDay, startTime: newStart, endTime: newEnd });
  }

  const pendingDropSuggestion = pendingDrop
    ? suggestions.find((s) => s.id === pendingDrop.suggestionId)
    : null;

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="flex flex-col gap-3">
        <SuggestionTray tripId={tripId} suggestions={suggestions} loading={suggestionsLoading} />
        <div className="flex gap-3 overflow-x-auto pb-2">
          {days.map((day) => (
            <TimelineDayColumn
              key={day}
              day={day}
              stops={stops
                .filter((s) => s.day === day)
                .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())}
              conflicts={conflicts}
              selectedStopId={selectedStopId}
              onSelectStop={onSelectStop}
              onEditTime={(stop) => setPendingEditStop(stop)}
            />
          ))}
        </div>
      </div>

      <TimePickerModal
        open={pendingDrop != null}
        title={pendingDropSuggestion ? `When should ${pendingDropSuggestion.name} be?` : "Choose a time"}
        subtitle={pendingDrop ? `Day ${pendingDrop.day}` : undefined}
        defaultTime={
          pendingDrop ? toHhMm(defaultStartTimeForDay(stops, pendingDrop.day, trip.startDate)) : "10:00"
        }
        onCancel={() => setPendingDrop(null)}
        onConfirm={(time) => {
          if (!pendingDrop) return;
          const [hours, minutes] = time.split(":").map(Number);
          const startTime = withDay(new Date(0, 0, 0, hours, minutes), trip.startDate, pendingDrop.day);
          void addSuggestionToDay(tripId, pendingDrop.suggestionId, pendingDrop.day, currentUid, startTime);
          setPendingDrop(null);
        }}
      />

      <TimePickerModal
        open={pendingEditStop != null}
        title={pendingEditStop ? `When should ${pendingEditStop.name} be?` : "Choose a time"}
        subtitle={pendingEditStop ? `Day ${pendingEditStop.day}` : undefined}
        defaultTime={pendingEditStop ? toHhMm(pendingEditStop.startTime) : "10:00"}
        onCancel={() => setPendingEditStop(null)}
        onConfirm={(time) => {
          if (!pendingEditStop) return;
          const [hours, minutes] = time.split(":").map(Number);
          const durationMs = pendingEditStop.endTime.getTime() - pendingEditStop.startTime.getTime();
          const newStart = new Date(pendingEditStop.startTime);
          newStart.setHours(hours, minutes, 0, 0);
          const newEnd = new Date(newStart.getTime() + durationMs);
          void updateStopSchedule(tripId, pendingEditStop.id, {
            day: pendingEditStop.day,
            startTime: newStart,
            endTime: newEnd,
          });
          setPendingEditStop(null);
        }}
      />
    </DndContext>
  );
}
