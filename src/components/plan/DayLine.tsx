import { useDraggable, useDroppable } from "@dnd-kit/core";
import { Bike, Car, Footprints, Navigation, Pencil, Plus, Ship, Star, TrainFront } from "lucide-react";
import { Button } from "../ui/Button";
import { acceptRecommendation, updateStopSchedule } from "../../lib/actions";
import { dayDate, formatCurrency, formatDuration, formatShortDate, formatTime, formatWeekday } from "../../lib/format";
import { announce, attempt, attemptWithUndo } from "../../lib/notify";
import { dayColor, minutesBetween, MODE_LABEL } from "../../lib/plan";
import type { TransportLeg, Trip, TripConflict, TripRecommendation, TripStop } from "../../types/trip";

const MODE_ICON: Record<TransportLeg["mode"], typeof Ship> = {
  walk: Footprints,
  transit: TrainFront,
  uber: Car,
  rental_car: Car,
  bike: Bike,
  ferry: Ship,
  other: Navigation,
};

type Props = {
  trip: Trip;
  day: number;
  stops: TripStop[];
  conflicts: TripConflict[];
  recommendations: TripRecommendation[];
  selectedStopId: string | null;
  dragging: boolean;
  onSelect: (id: string) => void;
  onEdit: (stop: TripStop) => void;
};

/**
 * One day drawn as a transit line: stops are stations, travel is track, and
 * the length of track grows with the time between stops. A connection that
 * can't be made breaks the line.
 */
export function DayLine(props: Props) {
  const { trip, day, stops, conflicts, recommendations, dragging } = props;
  const date = dayDate(trip.startDate, day);
  const color = dayColor(day);
  const start = useDroppable({ id: `start-${day}` });
  const end = useDroppable({ id: `end-${day}` });

  return (
    <section aria-label={`Day ${day}, ${formatWeekday(date)}`} id={`day-${day}`} className="flex min-w-[300px] flex-1 scroll-ml-1 scroll-mt-16 flex-col md:snap-start">
      <header
        ref={start.setNodeRef}
        className={`flex items-center gap-3 rounded-lg py-2 transition-colors ${start.isOver ? "bg-primary-soft" : ""}`}
      >
        <span
          className="ml-[70px] flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-on-primary"
          style={{ backgroundColor: color }}
        >
          <span className="translate-y-px">{day}</span>
        </span>
        <h2 className="text-lg font-bold">
          {formatWeekday(date)} <span className="font-normal text-text-muted">{formatShortDate(date)}</span>
        </h2>
      </header>

      <ol className="flex flex-col">
        {stops.map((stop, i) => {
          const prev = stops[i - 1];
          const between = (ids: string[]) => prev && ids.includes(prev.id) && ids.includes(stop.id);
          return (
            <li key={stop.id}>
              {prev ? (
                <Track
                  trip={trip}
                  prev={prev}
                  next={stop}
                  color={color}
                  conflict={conflicts.find((c) => !c.resolved && between(c.affectedStopIds))}
                  recommendation={recommendations.find((r) => r.status === "active" && between(r.relatedStopIds))}
                />
              ) : (
                <div className="ml-[82px] h-3 w-1" style={{ backgroundColor: color }} />
              )}
              <Station {...props} stop={stop} color={color} last={i === stops.length - 1} />
            </li>
          );
        })}
      </ol>

      <div
        ref={end.setNodeRef}
        className={`ml-[70px] min-h-16 flex-1 rounded-lg border border-dashed px-4 py-5 text-sm transition-colors ${
          end.isOver
            ? "border-primary bg-primary-soft text-text-primary"
            : dragging || stops.length === 0
              ? "mt-2 border-border text-text-muted"
              : "border-transparent text-transparent"
        }`}
      >
        {stops.length === 0 && !dragging ? "Nothing planned yet. Add a place from the list below." : "Drop at the end of the day"}
      </div>
    </section>
  );
}

function Station({
  stop,
  color,
  last,
  selectedStopId,
  onSelect,
  onEdit,
}: Props & { stop: TripStop; color: string; last: boolean }) {
  const drag = useDraggable({ id: stop.id });
  const drop = useDroppable({ id: `after-${stop.id}`, disabled: drag.isDragging });
  const selected = stop.id === selectedStopId;
  // The rating is already shown, and what somebody asked for says more than the detour does.
  const reasons = stop.fitReasons.filter((r) => !/^\d(\.\d)?\/5 /.test(r));
  const reason = reasons.find((r) => !r.startsWith("Adds about")) ?? reasons[0];

  return (
    <div
      ref={drop.setNodeRef}
      id={`stop-${stop.id}`}
      className="arrive grid scroll-m-24 grid-cols-[62px_28px_minmax(0,1fr)] gap-x-2"
    >
      <p className="pt-3 text-right text-sm font-semibold tabular-nums text-text-primary">{formatTime(stop.startTime)}</p>
      <div className="relative flex justify-center" aria-hidden="true">
        <span className={`absolute top-0 w-1 ${last ? "h-5" : "h-full"}`} style={{ backgroundColor: color }} />
        <span
          className="absolute top-3 h-[18px] w-[18px] rounded-full border-4 bg-bg"
          style={{ borderColor: selected ? "rgb(var(--text-primary))" : color, boxShadow: selected ? `0 0 0 3px ${color}` : undefined }}
        />
      </div>
      <div
        ref={drag.setNodeRef}
        className={`group relative rounded-xl border transition-colors ${drag.isDragging ? "opacity-40" : ""} ${
          selected ? "border-primary bg-primary-soft/60" : "border-border bg-surface hover:border-text-muted/50"
        } ${drop.isOver ? "after:absolute after:inset-x-0 after:-bottom-2 after:h-1 after:rounded-full after:bg-primary" : ""}`}
      >
        <div
          {...drag.listeners}
          {...drag.attributes}
          aria-label={`${stop.name}, ${formatTime(stop.startTime)}. Press space to pick up and move.`}
          onClick={() => onSelect(stop.id)}
          className="cursor-grab touch-manipulation rounded-xl px-3.5 py-2.5 active:cursor-grabbing"
        >
          <p className="pr-7 text-base font-bold leading-snug">{stop.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-sm tabular-nums text-text-secondary">
            <span>until {formatTime(stop.endTime)}</span>
            <span>{formatCurrency(stop.estimatedCostPerPerson)}</span>
            {stop.quality.rating != null && (
              <span className="inline-flex items-center gap-1">
                <Star size={12} className="-translate-y-px fill-current" aria-hidden="true" />
                {stop.quality.rating.toFixed(1)}
              </span>
            )}
          </p>
          {reason && <p className="mt-1 text-sm text-text-muted">{reason}</p>}
        </div>
        <button
          type="button"
          onClick={() => onEdit(stop)}
          aria-label={`Edit or remove ${stop.name}`}
          title="Edit or remove"
          className="absolute right-1 top-1 rounded-md p-2.5 text-text-muted hover:bg-surface-hover hover:text-text-primary"
        >
          <Pencil size={14} />
        </button>
      </div>
    </div>
  );
}

function Track({
  trip,
  prev,
  next,
  color,
  conflict,
  recommendation,
}: {
  trip: Trip;
  prev: TripStop;
  next: TripStop;
  color: string;
  conflict?: TripConflict;
  recommendation?: TripRecommendation;
}) {
  const leg = next.transportFromPrevious;
  const gap = minutesBetween(prev.endTime, next.startTime);
  const spare = gap - (leg?.durationMinutes ?? 0);
  const broken = conflict && conflict.severity !== "info";
  const Icon = leg ? MODE_ICON[leg.mode] : Navigation;
  const place = recommendation?.recommendation as { name?: string } | undefined;
  const fix = conflict?.suggestedFixes.find((f) => f.action === "move_stop");
  // Enough to clear the travel time and buffer, rounded to a time people would actually pick.
  const shift = Math.ceil(((conflict?.estimatedOverrunMinutes ?? 0) as number) / 5) * 5;

  function applyFix() {
    const move = shift * 60000;
    const { day, startTime, endTime } = next;
    const later = new Date(startTime.getTime() + move);
    attemptWithUndo(
      updateStopSchedule(trip.id, next.id, { day, startTime: later, endTime: new Date(endTime.getTime() + move) }, trip.timeZone),
      `${next.name} now starts at ${formatTime(later)}`,
      () => updateStopSchedule(trip.id, next.id, { day, startTime, endTime }, trip.timeZone),
      "Couldn't move that stop. Try again.",
    );
  }

  return (
    <div
      className="grid grid-cols-[62px_28px_minmax(0,1fr)] gap-x-2"
      style={{ minHeight: Math.min(112, Math.max(44, gap * 0.4)) }}
    >
      <span />
      <div className="flex justify-center" aria-hidden="true">
        {broken ? (
          <span className="flex h-full w-1 flex-col justify-between">
            <span className="h-3" style={{ backgroundColor: color }} />
            <span className="my-1.5 flex-1 border-l-4 border-dotted border-danger" />
            <span className="h-3" style={{ backgroundColor: color }} />
          </span>
        ) : (
          <span className="h-full w-1" style={{ backgroundColor: color }} />
        )}
      </div>
      <div className="flex flex-col justify-center gap-2 py-2.5 pl-1">
        {broken ? (
          <div role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5">
            <p className="text-[15px] font-bold text-text-primary">
              {gap < 0
                ? `Overlaps ${prev.name} by ${formatDuration(-gap)}`
                : `${formatDuration(conflict.travelTimeMinutes)} away, but you only have ${formatDuration(gap)}`}
            </p>
            {fix && (
              <Button size="sm" className="mt-2" onClick={applyFix}>
                Start {formatDuration(shift)} later
              </Button>
            )}
          </div>
        ) : (
          leg && (
            <p className="flex gap-x-1.5 text-sm text-text-secondary">
              <Icon size={14} className="mt-[3px] shrink-0" aria-hidden="true" />
              <span className="flex flex-wrap gap-x-1.5">
              <span className="tabular-nums">
                {formatDuration(leg.durationMinutes)} {MODE_LABEL[leg.mode]}
                {leg.estimatedCostPerPerson ? `, ${formatCurrency(leg.estimatedCostPerPerson)}` : ""}
              </span>
              {conflict && <span className="text-warning">Tight connection</span>}
              {spare >= 60 && <span className="text-text-muted">then {formatDuration(spare)} free</span>}
              </span>
            </p>
          )
        )}
        {recommendation && place?.name && (
          <button
            type="button"
            onClick={() => {
              attempt(acceptRecommendation(trip.id, recommendation.id), "Couldn't add that stop. Try again.");
              announce(`Added ${place.name}`);
            }}
            className="flex w-fit items-center gap-2 rounded-xl border border-dashed border-primary/70 px-3 py-2 text-left text-sm font-semibold text-text-primary hover:bg-primary-soft"
          >
            <Plus size={15} className="text-primary" aria-hidden="true" />
            Add {place.name} here
          </button>
        )}
      </div>
    </div>
  );
}
