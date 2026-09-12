import { formatCurrency } from "../../lib/format";
import type { TripAnalysis } from "../../types/trip";

export function TripCostSummary({ budget }: { budget: TripAnalysis["budget"] | null }) {
  if (!budget) return null;

  return (
    <div className="flex flex-wrap gap-6 rounded-card border border-border bg-surface p-4">
      <div>
        <p className="text-xs uppercase tracking-wide text-text-muted">Estimated total</p>
        <p className="mt-1 text-lg font-semibold text-text-primary">
          {formatCurrency(budget.estimatedTotal)}
        </p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide text-text-muted">Per person</p>
        <p className="mt-1 text-lg font-semibold text-text-primary">
          {formatCurrency(budget.estimatedPerPerson)}
        </p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide text-text-muted">Target</p>
        <p className="mt-1 text-lg font-semibold text-text-primary">
          {budget.targetPerPerson != null ? formatCurrency(budget.targetPerPerson) : "—"}
        </p>
      </div>
      <p className="mt-1 text-xs text-text-muted">
        Costs are estimates and may change — see the privacy/data note for details.
      </p>
    </div>
  );
}
