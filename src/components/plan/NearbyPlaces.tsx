import { useDraggable } from "@dnd-kit/core";
import { Plus, Star, X } from "lucide-react";
import { dismissSuggestion, restoreSuggestion } from "../../lib/actions";
import { formatCurrency } from "../../lib/format";
import { attemptWithUndo } from "../../lib/notify";
import type { TripSuggestion } from "../../types/trip";

const CATEGORY: Record<string, string> = {
  food: "Food",
  meal: "Food",
  market: "Market",
  shopping: "Shopping",
  museum: "Museum",
  outdoor: "Outdoors",
  scenic: "Views",
  nightlife: "Nightlife",
};

export function NearbyPlaces({
  tripId,
  suggestions,
  onAdd,
}: {
  tripId: string;
  suggestions: TripSuggestion[];
  onAdd: (s: TripSuggestion) => void;
}) {
  const active = suggestions
    .filter((s) => s.status === "active")
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  if (active.length === 0) return null;
  const source = active[0].providerAttribution;

  return (
    <section aria-label="Places nearby" className="mt-8 border-t border-border pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">Good fits nearby</h2>
        {source && <p className="text-sm text-text-muted">{source}</p>}
      </div>
      <ul className="mt-2 grid gap-x-6 sm:grid-cols-2">
        {active.map((s) => (
          <Place key={s.id} tripId={tripId} place={s} onAdd={() => onAdd(s)} />
        ))}
      </ul>
    </section>
  );
}

function Place({ tripId, place, onAdd }: { tripId: string; place: TripSuggestion; onAdd: () => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `place-${place.id}` });
  return (
    <li className={`flex items-center gap-1 border-b border-border/70 ${isDragging ? "opacity-40" : ""}`}>
      <div ref={setNodeRef} {...listeners} className="min-w-0 flex-1 cursor-grab py-2.5 active:cursor-grabbing">
        <p className="truncate text-[15px] font-bold">{place.name}</p>
        <p className="flex items-center gap-2 text-sm tabular-nums text-text-secondary">
          <span>{CATEGORY[place.category] ?? "Activity"}</span>
          {place.rating != null && (
            <span className="inline-flex items-center gap-1">
              <Star size={12} className="-translate-y-px fill-current" aria-hidden="true" />
              {place.rating.toFixed(1)}
            </span>
          )}
          <span>{formatCurrency(place.estimatedCostPerPerson)}</span>
        </p>
        {place.fitReasons?.[0] && <p className="truncate text-sm text-text-muted">{place.fitReasons[0]}</p>}
      </div>
      <button
        type="button"
        onClick={onAdd}
        aria-label={`Add ${place.name} to the plan`}
        title="Add to plan"
        className="rounded-lg p-2 text-primary hover:bg-primary-soft"
      >
        <Plus size={18} />
      </button>
      <button
        type="button"
        onClick={() => attemptWithUndo(dismissSuggestion(tripId, place.id), `Hid ${place.name}`, () => restoreSuggestion(tripId, place.id), "Couldn't hide that place. Try again.")}
        aria-label={`Hide ${place.name}`}
        title="Hide"
        className="rounded-lg p-2 text-text-muted hover:bg-surface-hover hover:text-text-primary"
      >
        <X size={16} />
      </button>
    </li>
  );
}
