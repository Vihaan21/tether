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
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { DraftPlan } from "./DraftPlan";
import { DayLine } from "./DayLine";
import { NearbyPlaces } from "./NearbyPlaces";
import { SwapModal } from "./SwapModal";
import { ScheduleModal } from "./ScheduleModal";
import { SkeletonList } from "../ui/Skeleton";
import { addSuggestionToDay, setStopStatus, updateStopSchedule } from "../../lib/actions";
import { dayDate, formatTime, formatWeekday } from "../../lib/format";
import { announce, attempt, attemptWithUndo } from "../../lib/notify";
import { atTime, bestSlot, dayColor, emptyDays, minutesBetween, slotFor, stopsOnDay, toHhMm, tripDayCount } from "../../lib/plan";
import type { Trip, TripConflict, TripPreference, TripRecommendation, TripStop, TripSuggestion } from "../../types/trip";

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
  removedStops,
  conflicts,
  recommendations,
  suggestions,
  preferences,
  loading,
  uid,
  selectedStopId,
  onSelect,
  onShow,
}: {
  trip: Trip;
  stops: TripStop[];
  removedStops: TripStop[];
  conflicts: TripConflict[];
  recommendations: TripRecommendation[];
  suggestions: TripSuggestion[];
  preferences: TripPreference[];
  loading: boolean;
  uid: string;
  selectedStopId: string | null;
  onSelect: (id: string) => void;
  onShow: (id: string) => void;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<TripStop | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Long-press on touch, so swiping still scrolls the plan.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  if (loading) return <SkeletonList rows={5} />;

  const days = Array.from({ length: tripDayCount(trip) }, (_, i) => i + 1);
  const open = emptyDays(trip, stops);
  const dragged =
    stops.find((s) => s.id === draggingId)?.name ??
    suggestions.find((s) => `place-${s.id}` === draggingId)?.name;

  // What screen readers hear. The library's own messages read out ids.
  const nameOf = (id: string | number) => stops.find((s) => s.id === id)?.name ?? suggestions.find((s) => `place-${s.id}` === id)?.name ?? "Place";
  const placeOf = (id: string | number) => {
    const [, kind, rest] = /^(start|end|after)-(.+)$/.exec(String(id)) ?? [];
    if (kind === "after") return `after ${nameOf(rest)}`;
    return kind ? `at the ${kind} of ${formatWeekday(dayDate(trip.startDate, Number(rest)))}` : "here";
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${nameOf(active.id)} would go ${placeOf(over.id)}.` : `${nameOf(active.id)} isn't over a spot in the plan.`),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${nameOf(active.id)} ${placeOf(over.id)}.` : `${nameOf(active.id)} stayed where it was.`),
    onDragCancel: ({ active }) => `${nameOf(active.id)} stayed where it was.`,
  };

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
    const suggestion = suggestions.find((s) => `place-${s.id}` === active.id);
    const startTime = slotFor(trip, others, day, anchor ?? (kind as "start" | "end"), duration, stop ?? suggestion);

    if (stop) {
      reschedule(stop, day, startTime, duration);
      return;
    }
    if (suggestion) setEditing({ kind: "suggestion", suggestion, day, time: toHhMm(startTime) });
  }

  function reschedule(stop: TripStop, day: number, startTime: Date, minutes: number) {
    const endTime = new Date(startTime.getTime() + minutes * 60000);
    const same = day === stop.day && +startTime === +stop.startTime && +endTime === +stop.endTime;
    if (same) return;
    const { day: oldDay, startTime: oldStart, endTime: oldEnd } = stop;
    attemptWithUndo(
      updateStopSchedule(trip.id, stop.id, { day, startTime, endTime }, trip.timeZone),
      `${stop.name}: ${days.length > 1 && day !== oldDay ? `day ${day}, ` : ""}${formatTime(startTime)} to ${formatTime(endTime)}`,
      () => updateStopSchedule(trip.id, stop.id, { day: oldDay, startTime: oldStart, endTime: oldEnd }, trip.timeZone),
      "Couldn't move that stop. Try again.",
    );
  }

  function remove(stop: TripStop) {
    setEditing(null);
    attemptWithUndo(
      setStopStatus(trip.id, stop.id, "rejected"),
      `Removed ${stop.name}`,
      () => setStopStatus(trip.id, stop.id, stop.status),
      "Couldn't remove that stop. Try again.",
    );
  }

  function save(day: number, time: string, minutes: number) {
    if (!editing) return;
    const startTime = atTime(trip, day, time);
    if (editing.kind === "stop") {
      reschedule(editing.stop, day, startTime, minutes);
    } else {
      attempt(
        addSuggestionToDay(trip.id, editing.suggestion.id, day, uid, startTime, trip.timeZone),
        "Couldn't add that place. Try again.",
      );
      const stopId = `stop-from-suggestion-${editing.suggestion.id}`;
      announce(`Added ${editing.suggestion.name}`, { label: "Show", run: () => onShow(stopId) });
    }
    setEditing(null);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: "Press space to pick this up, the arrow keys to move it, and space again to drop it. Escape cancels. The Edit button next to it changes the time without dragging." },
      }}
      onDragStart={(e) => setDraggingId(String(e.active.id))}
      onDragCancel={() => setDraggingId(null)}
      onDragEnd={onDragEnd}
    >
      {open.length > 0 && <DraftPlan trip={trip} days={open} preferences={preferences} uid={uid} />}
      {days.length > 2 && (
        <nav aria-label="Days" className="-mb-1 flex gap-1.5 overflow-x-auto">
          {days.map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => document.getElementById(`day-${day}`)?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" })}
              className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold text-text-secondary hover:border-text-muted/60 hover:text-text-primary"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: dayColor(day) }} aria-hidden="true" />
              {formatWeekday(dayDate(trip.startDate, day)).slice(0, 3)} {dayDate(trip.startDate, day).getDate()}
            </button>
          ))}
        </nav>
      )}
      <div className={`flex flex-col gap-x-6 gap-y-8 md:flex-row md:overflow-x-auto md:pb-2 ${draggingId ? "" : "md:snap-x md:snap-proximity"}`}>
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

      {removedStops.length > 0 && (
        <section aria-label="Removed stops" className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
          <h2>Removed</h2>
          {removedStops.map((stop) => (
            <span key={stop.id} className="flex items-center rounded-full border border-border pl-3">
              {stop.name}
              <button
                type="button"
                aria-label={`Put ${stop.name} back`}
                onClick={() => {
                  attempt(setStopStatus(trip.id, stop.id, "proposed"), "Couldn't put that back. Try again.");
                  announce(`${stop.name} is back in the plan`, { label: "Show", run: () => onShow(stop.id) });
                }}
                className="h-8 rounded-full px-3 font-semibold text-primary hover:bg-surface-hover"
              >
                Put back
              </button>
            </span>
          ))}
        </section>
      )}

      <NearbyPlaces
        tripId={trip.id}
        suggestions={suggestions}
        onAdd={(suggestion) => {
          const { day, startTime } = bestSlot(trip, stops, suggestion);
          setEditing({ kind: "suggestion", suggestion, day, time: toHhMm(startTime) });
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
          title={editing.kind === "stop" ? editing.stop.name : `Add ${editing.suggestion.name}`}
          action={editing.kind === "stop" ? "Save" : "Add to plan"}
          trip={trip}
          days={days}
          initialDay={editing.day}
          initialTime={editing.time}
          initialMinutes={editing.kind === "stop" ? minutesBetween(editing.stop.startTime, editing.stop.endTime) : undefined}
          place={editing.kind === "suggestion" ? editing.suggestion : undefined}
          onRemove={editing.kind === "stop" ? () => remove(editing.stop) : undefined}
          onSwap={
            editing.kind === "stop" && editing.stop.category !== "transport"
              ? () => {
                  setSwapping(editing.stop);
                  setEditing(null);
                }
              : undefined
          }
          onCancel={() => setEditing(null)}
          onSave={save}
        />
      )}
      {swapping && <SwapModal
          tripId={trip.id}
          stop={swapping}
          late={conflicts.some((c) => !c.resolved && c.affectedStopIds.includes(swapping.id))}
          onClose={() => setSwapping(null)} />}
    </DndContext>
  );
}
