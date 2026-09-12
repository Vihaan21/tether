import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { TimelineDayColumn } from "./TimelineDayColumn";
import { PlanEmptyState } from "./PlanEmptyState";
import { SkeletonList } from "../ui/Skeleton";
import { updateStopSchedule } from "../../lib/actions";
import type { Trip, TripConflict, TripStop } from "../../types/trip";

function withDay(date: Date, tripStartDate: Date, day: number): Date {
  const base = new Date(tripStartDate);
  base.setDate(base.getDate() + (day - 1));
  base.setHours(date.getHours(), date.getMinutes(), 0, 0);
  return base;
}

/**
 * Renders stops grouped by day with dnd-kit wired for cross-day dragging.
 * Dropping a stop on another day's column writes the new day/time via
 * updateStopSchedule; full travel-time conflict re-checking on drop is a
 * later phase (Cloud Function's job) — dragging here is functional and
 * syncs live, but does not itself run feasibility analysis.
 */
export function TripTimeline({
  tripId,
  trip,
  stops,
  conflicts,
  loading,
  selectedStopId,
  onSelectStop,
}: {
  tripId: string;
  trip: Trip;
  stops: TripStop[];
  conflicts: TripConflict[];
  loading: boolean;
  selectedStopId: string | null;
  onSelectStop: (stopId: string) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (loading) return <SkeletonList rows={4} />;
  if (stops.length === 0) return <PlanEmptyState />;

  const days = Array.from(new Set(stops.map((s) => s.day))).sort((a, b) => a - b);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const stop = stops.find((s) => s.id === active.id);
    if (!stop) return;

    const overDayMatch = /^day-(\d+)$/.exec(String(over.id));
    const targetDay = overDayMatch
      ? Number(overDayMatch[1])
      : stops.find((s) => s.id === over.id)?.day;

    if (targetDay == null || targetDay === stop.day) return;

    const newStart = withDay(stop.startTime, trip.startDate, targetDay);
    const newEnd = withDay(stop.endTime, trip.startDate, targetDay);
    void updateStopSchedule(tripId, stop.id, { day: targetDay, startTime: newStart, endTime: newEnd });
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {days.map((day) => (
          <TimelineDayColumn
            key={day}
            day={day}
            stops={stops.filter((s) => s.day === day)}
            conflicts={conflicts}
            selectedStopId={selectedStopId}
            onSelectStop={onSelectStop}
          />
        ))}
      </div>
    </DndContext>
  );
}
