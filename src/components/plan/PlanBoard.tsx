import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { DayLine } from "./DayLine";
import { NearbyPlaces } from "./NearbyPlaces";
import { ScheduleModal } from "./ScheduleModal";
import { SkeletonList } from "../ui/Skeleton";
import { addSuggestionToDay, updateStopSchedule } from "../../lib/actions";
import { attempt } from "../../lib/notify";
import { atTime, minutesBetween, slotFor, stopsOnDay, toHhMm, tripDayCount } from "../../lib/plan";
import type { Trip, TripConflict, TripRecommendation, TripStop, TripSuggestion } from "../../types/trip";

type Editing =
  | { kind: "stop"; stop: TripStop; day: number; time: string }
  | { kind: "suggestion"; suggestion: TripSuggestion; day: number; time: string };

const collide: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

export function PlanBoard({
  trip,
  stops,
  conflicts,
  recommendations,
  suggestions,
  loading,
  uid,
  selectedStopId,
  onSelect,
}: {
  trip: Trip;
  stops: TripStop[];
  conflicts: TripConflict[];
  recommendations: TripRecommendation[];
  suggestions: TripSuggestion[];
  loading: boolean;
  uid: string;
  selectedStopId: string | null;
  onSelect: (id: string) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Long-press on touch, so swiping still scrolls the plan.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  if (loading) return <SkeletonList rows={5} />;

  const days = Array.from({ length: tripDayCount(trip) }, (_, i) => i + 1);
  const dragged =
    stops.find((s) => s.id === draggingId)?.name ??
    suggestions.find((s) => `place-${s.id}` === draggingId)?.name;

  function onDragEnd({ active, over }: DragEndEvent) {
    setDraggingId(null);
    if (!over) return;
    const [, kind, rest] = /^(start|end|after)-(.+)$/.exec(String(over.id)) ?? [];
    if (!kind) return;

    const stop = stops.find((s) => s.id === active.id);
    const anchor = kind === "after" ? stops.find((s) => s.id === rest) : undefined;
    const day = anchor?.day ?? Number(rest);
    const others = stops.filter((s) => s.id !== active.id);
    const duration = stop ? minutesBetween(stop.startTime, stop.endTime) : 60;
    const startTime = slotFor(trip, others, day, anchor ?? (kind as "start" | "end"), duration);

    if (stop) {
      const endTime = new Date(startTime.getTime() + duration * 60000);
      attempt(updateStopSchedule(trip.id, stop.id, { day, startTime, endTime }, trip.timeZone), "Couldn't move that stop. Try again.");
      return;
    }
    const suggestion = suggestions.find((s) => `place-${s.id}` === active.id);
    if (suggestion) setEditing({ kind: "suggestion", suggestion, day, time: toHhMm(startTime) });
  }

  function save(day: number, time: string) {
    if (!editing) return;
    const startTime = atTime(trip, day, time);
    if (editing.kind === "stop") {
      const { stop } = editing;
      const endTime = new Date(startTime.getTime() + (stop.endTime.getTime() - stop.startTime.getTime()));
      attempt(updateStopSchedule(trip.id, stop.id, { day, startTime, endTime }, trip.timeZone), "Couldn't move that stop. Try again.");
    } else {
      attempt(
        addSuggestionToDay(trip.id, editing.suggestion.id, day, uid, startTime, trip.timeZone),
        "Couldn't add that place. Try again.",
      );
    }
    setEditing(null);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      onDragStart={(e) => setDraggingId(String(e.active.id))}
      onDragCancel={() => setDraggingId(null)}
      onDragEnd={onDragEnd}
    >
      <div className="flex flex-col gap-x-6 gap-y-8 md:flex-row md:overflow-x-auto md:pb-2">
        {days.map((day) => (
          <DayLine
            key={day}
            trip={trip}
            day={day}
            stops={stopsOnDay(stops, day)}
            conflicts={conflicts}
            recommendations={recommendations}
            selectedStopId={selectedStopId}
            dragging={draggingId !== null}
            onSelect={onSelect}
            onEdit={(stop) => setEditing({ kind: "stop", stop, day: stop.day, time: toHhMm(stop.startTime) })}
          />
        ))}
      </div>

      <NearbyPlaces
        tripId={trip.id}
        suggestions={suggestions}
        onAdd={(suggestion) => {
          // Offer the emptiest day first.
          const day = [...days].sort((a, b) => stopsOnDay(stops, a).length - stopsOnDay(stops, b).length)[0];
          setEditing({ kind: "suggestion", suggestion, day, time: toHhMm(slotFor(trip, stops, day, "end")) });
        }}
      />

      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="w-fit cursor-grabbing rounded-xl border border-primary bg-primary-soft px-3.5 py-2.5 text-base font-bold">
            {dragged}
          </div>
        )}
      </DragOverlay>

      {editing && (
        <ScheduleModal
          title={editing.kind === "stop" ? `Move ${editing.stop.name}` : `Add ${editing.suggestion.name}`}
          action={editing.kind === "stop" ? "Move stop" : "Add to plan"}
          trip={trip}
          days={days}
          initialDay={editing.day}
          initialTime={editing.time}
          onCancel={() => setEditing(null)}
          onSave={save}
        />
      )}
    </DndContext>
  );
}
