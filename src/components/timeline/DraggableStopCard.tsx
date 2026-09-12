import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Star, AlertTriangle } from "lucide-react";
import { Badge } from "../ui/Badge";
import { formatCurrency, formatTime } from "../../lib/format";
import type { StopStatus, TripStop } from "../../types/trip";

const STATUS_TONE: Record<StopStatus, "neutral" | "primary" | "success" | "warning"> = {
  suggested: "warning",
  proposed: "neutral",
  confirmed: "success",
  rejected: "neutral",
};

const STATUS_LABEL: Record<StopStatus, string> = {
  suggested: "Suggested",
  proposed: "Proposed",
  confirmed: "Confirmed",
  rejected: "Rejected",
};

export function DraggableStopCard({
  stop,
  hasConflict,
  isSelected,
  onSelect,
}: {
  stop: TripStop;
  hasConflict: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: stop.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
        isSelected ? "border-primary bg-primary-soft/40" : "border-border bg-surface-elevated"
      } ${hasConflict ? "ring-1 ring-danger/60" : ""}`}
    >
      <button
        {...attributes}
        {...listeners}
        aria-label={`Reschedule ${stop.name}. Drag with a pointer, or press space to pick up, use arrow keys to move, and press space again to drop.`}
        title="Drag to reschedule (or use arrow keys)"
        className="mt-0.5 cursor-grab rounded text-text-muted hover:text-text-secondary focus-visible:text-primary active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate font-medium text-text-primary">{stop.name}</p>
          <div className="flex shrink-0 items-center gap-1.5">
            {hasConflict && <AlertTriangle size={13} className="text-danger" aria-hidden="true" />}
            <Badge tone={STATUS_TONE[stop.status]}>{STATUS_LABEL[stop.status]}</Badge>
          </div>
        </div>
        <p className="mt-0.5 text-xs text-text-secondary">
          {formatTime(stop.startTime)} – {formatTime(stop.endTime)}
          {stop.estimatedCostPerPerson != null && (
            <> · {formatCurrency(stop.estimatedCostPerPerson)}/person</>
          )}
        </p>
        {stop.quality.rating != null && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-text-muted">
            <Star size={11} className="text-[var(--warning)]" aria-hidden="true" />
            {stop.quality.rating.toFixed(1)} · {stop.quality.reviewCount?.toLocaleString() ?? "—"} reviews
          </p>
        )}
        {stop.fitReasons.length > 0 && (
          <p className="mt-1 text-xs text-text-muted">{stop.fitReasons[0]}</p>
        )}
      </div>
    </div>
  );
}
