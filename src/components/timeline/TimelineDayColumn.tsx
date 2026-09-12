import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { DraggableStopCard } from "./DraggableStopCard";
import { TransportLegRow } from "./TransportLegRow";
import { ConflictBanner } from "./ConflictBanner";
import { formatDayLabel } from "../../lib/format";
import type { TripConflict, TripStop } from "../../types/trip";

export function TimelineDayColumn({
  day,
  stops,
  conflicts,
  selectedStopId,
  onSelectStop,
  onEditTime,
}: {
  day: number;
  stops: TripStop[];
  conflicts: TripConflict[];
  selectedStopId: string | null;
  onSelectStop: (stopId: string) => void;
  onEditTime: (stop: TripStop) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day-${day}` });
  const stopIds = stops.map((s) => s.id);

  return (
    <div
      ref={setNodeRef}
      className={`flex min-w-[280px] flex-1 flex-col gap-2 rounded-card border p-3 transition-colors ${
        isOver ? "border-primary bg-primary-soft/20" : "border-border bg-surface"
      }`}
    >
      <h3 className="text-sm font-semibold text-text-primary">{formatDayLabel(day)}</h3>
      <SortableContext items={stopIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-1">
          {stops.map((stop, i) => {
            // Each conflict names an adjacent pair ([prev.id, next.id]) and
            // explains the gap *arriving at* the later stop — show its
            // banner once, attached only to that later stop, not to both.
            const affectingConflicts = conflicts.filter(
              (c) => !c.resolved && c.affectedStopIds[c.affectedStopIds.length - 1] === stop.id,
            );
            return (
              <div key={stop.id} className="flex flex-col gap-1">
                {i > 0 && stop.transportFromPrevious && (
                  <TransportLegRow leg={stop.transportFromPrevious} />
                )}
                {affectingConflicts.map((c) => (
                  <ConflictBanner key={c.id} conflict={c} />
                ))}
                <DraggableStopCard
                  stop={stop}
                  hasConflict={affectingConflicts.length > 0}
                  isSelected={stop.id === selectedStopId}
                  onSelect={() => onSelectStop(stop.id)}
                  onEditTime={() => onEditTime(stop)}
                />
              </div>
            );
          })}
        </div>
      </SortableContext>
    </div>
  );
}
