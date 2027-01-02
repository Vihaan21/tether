import { useState } from "react";
import { Button } from "../ui/Button";
import { findSaving, swapStop, undoSwap } from "../../lib/actions";
import { formatCurrency } from "../../lib/format";
import { attemptWithUndo } from "../../lib/notify";
import type { SwapOption } from "../../../functions/src/services/analysis/swapStop";
import type { TripStop } from "../../types/trip";

/** Over budget is a decision, not just a red bar: offer the one swap that helps most. */
export function BudgetHelp({ tripId, over, stops }: { tripId: string; over: number; stops: TripStop[] }) {
  const [state, setState] = useState<"idle" | "looking" | "none" | "failed">("idle");
  const [saving, setSaving] = useState<{ stopId: string; option: SwapOption } | null>(null);
  const stop = stops.find((s) => s.id === saving?.stopId);

  async function look() {
    setState("looking");
    try {
      const found = await findSaving(tripId, over);
      setSaving(found);
      setState(found ? "idle" : "none");
    } catch {
      setState("failed");
    }
  }

  return (
    <article className="border-b border-border px-4 py-4">
      <h3 className="text-base font-bold">{formatCurrency(Math.ceil(over))} each over budget</h3>
      {saving && stop ? (
        <>
          <p className="mt-1 text-[15px] text-text-secondary">
            Swap {stop.name} ({formatCurrency(stop.estimatedCostPerPerson)}) for {saving.option.name} ({formatCurrency(saving.option.estimatedCostPerPerson)}
            {saving.option.rating != null ? `, rated ${saving.option.rating.toFixed(1)}` : ""}) and save ${Math.round(saving.option.saves)} each. Same time, nothing else moves.
          </p>
          <div className="mt-3 flex gap-1.5">
            <Button
              size="sm"
              onClick={() =>
                attemptWithUndo(
                  swapStop(tripId, stop.id, saving.option),
                  `Swapped ${stop.name} for ${saving.option.name}`,
                  () => undoSwap(tripId, stop.id),
                  "Couldn't make that swap. Try again.",
                )
              }
            >
              Swap
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSaving(null)}>
              Not now
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-[15px] text-text-secondary" role="status">
            {state === "none"
              ? "No single swap gets the cost down much. Removing a stop would."
              : state === "failed"
                ? "Couldn't look for savings. Try again."
                : "Tether can look for a cheaper place that fits the same slot."}
          </p>
          {state !== "none" && (
            <Button size="sm" className="mt-3" disabled={state === "looking"} onClick={() => void look()}>
              {state === "looking" ? "Looking" : "Find a saving"}
            </Button>
          )}
        </>
      )}
    </article>
  );
}
