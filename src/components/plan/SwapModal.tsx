import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { SkeletonList } from "../ui/Skeleton";
import { findSwaps, swapStop, undoSwap } from "../../lib/actions";
import { formatCurrency, formatTime } from "../../lib/format";
import { attemptWithUndo } from "../../lib/notify";
import type { SwapOption } from "../../../functions/src/services/analysis/swapStop";
import type { TripStop } from "../../types/trip";

/** Other places for one stop's time slot. Everything listed fits without moving the stops around it. */
export function SwapModal({ tripId, stop, late, onClose }: { tripId: string; stop: TripStop; late: boolean; onClose: () => void }) {
  const [options, setOptions] = useState<SwapOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    findSwaps(tripId, stop.id).then(
      (found) => current && setOptions(found),
      (err) => current && setError(err instanceof Error ? err.message : "Couldn't look for a swap. Try again."),
    );
    return () => {
      current = false;
    };
  }, [tripId, stop.id]);

  function choose(option: SwapOption) {
    attemptWithUndo(
      swapStop(tripId, stop.id, option),
      `Swapped ${stop.name} for ${option.name}`,
      () => undoSwap(tripId, stop.id),
      "Couldn't make that swap. Try again.",
    );
    onClose();
  }

  return (
    <Modal open onClose={onClose} title={`Instead of ${stop.name}`}>
      <p className="-mt-2 text-[15px] text-text-secondary">
        {formatTime(stop.startTime)} to {formatTime(stop.endTime)}.{" "}
        {options?.length ? (late ? "The timing around this stop doesn't work yet, and none of these makes it worse." : "These fit without moving anything else.") : null}
      </p>
      <div className="mt-4">
        {error ? (
          <p role="alert" className="text-[15px] text-danger">
            {error}
          </p>
        ) : options === null ? (
          <SkeletonList rows={3} />
        ) : options.length === 0 ? (
          <p className="text-[15px] text-text-secondary">
            Nothing nearby fits this time and what the group asked for. Try a longer slot, or move the stops around it.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {options.map((o) => (
              <li key={o.placeId} className="flex items-center gap-3 rounded-xl border border-border px-3.5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold leading-snug">{o.name}</p>
                  <p className="flex flex-wrap items-center gap-x-2.5 text-sm tabular-nums text-text-secondary">
                    {o.rating != null && (
                      <span className="inline-flex items-center gap-1">
                        <Star size={12} fill="currentColor" aria-hidden="true" /> {o.rating.toFixed(1)}
                      </span>
                    )}
                    <span>{formatCurrency(o.estimatedCostPerPerson)}</span>
                    {Math.abs(o.saves) >= 1 && (
                      <span className={o.saves > 0 ? "text-success" : ""}>
                        {o.saves > 0 ? `saves $${Math.round(o.saves)} with travel` : `$${Math.round(-o.saves)} more with travel`}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-text-secondary">{[o.note, o.fitReasons[0]].filter(Boolean).join(". ")}</p>
                </div>
                <Button size="sm" variant="secondary" aria-label={`Swap in ${o.name}`} onClick={() => choose(o)}>
                  Swap
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
