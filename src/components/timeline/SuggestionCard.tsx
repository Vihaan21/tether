import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { Star, X, GripVertical } from "lucide-react";
import { Badge } from "../ui/Badge";
import { formatCurrency } from "../../lib/format";
import { dismissSuggestion } from "../../lib/actions";
import type { TripSuggestion } from "../../types/trip";

const CATEGORY_LABEL: Record<string, string> = {
  food: "Food",
  meal: "Food",
  restaurant: "Food",
  activity: "Activity",
  outdoor: "Outdoor",
  shopping: "Shopping",
  market: "Market",
  scenic: "Scenic",
};

export function SuggestionCard({ tripId, suggestion }: { tripId: string; suggestion: TripSuggestion }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `suggestion-${suggestion.id}`,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex w-56 shrink-0 flex-col gap-1 rounded-card border border-border bg-surface p-3"
    >
      <div className="flex items-start justify-between gap-1">
        <div className="flex items-center gap-1 text-text-muted" {...attributes} {...listeners}>
          <GripVertical size={14} className="shrink-0 cursor-grab active:cursor-grabbing" aria-hidden="true" />
          <Badge tone="neutral">{CATEGORY_LABEL[suggestion.category] ?? "Suggestion"}</Badge>
        </div>
        <button
          type="button"
          aria-label={`Dismiss ${suggestion.name}`}
          className="rounded p-0.5 text-text-muted hover:text-text-primary"
          onClick={() => void dismissSuggestion(tripId, suggestion.id)}
        >
          <X size={14} />
        </button>
      </div>

      <p className="truncate text-sm font-semibold text-text-primary">{suggestion.name}</p>

      <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
        {suggestion.rating != null && (
          <span className="flex items-center gap-1">
            <Star size={12} className="text-[var(--warning)]" aria-hidden="true" />
            {suggestion.rating.toFixed(1)}
          </span>
        )}
        <span>{formatCurrency(suggestion.estimatedCostPerPerson)}/person</span>
      </div>

      <p className="text-[11px] text-text-muted">Drag onto a day to add it</p>
    </div>
  );
}
