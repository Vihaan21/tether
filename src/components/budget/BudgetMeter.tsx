import { formatCurrency } from "../../lib/format";
import type { TripAnalysis } from "../../types/trip";

const STATUS_LABEL: Record<TripAnalysis["budget"]["status"], string> = {
  under: "On track",
  near_limit: "Budget is getting tight",
  over: "Over target",
  unknown: "Estimate unavailable",
};

const STATUS_BAR_COLOR: Record<TripAnalysis["budget"]["status"], string> = {
  under: "var(--success)",
  near_limit: "var(--warning)",
  over: "var(--danger)",
  unknown: "var(--border)",
};

export function BudgetMeter({ budget }: { budget: TripAnalysis["budget"] | null }) {
  if (!budget) {
    return (
      <div>
        <p className="text-xs uppercase tracking-wide text-text-muted">Budget</p>
        <p className="mt-2 text-sm text-text-muted">Not calculated yet.</p>
      </div>
    );
  }

  const target = budget.targetPerPerson;
  const ratio = target ? Math.min(1, budget.estimatedPerPerson / target) : 0;

  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-text-muted">Budget</p>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-lg font-semibold text-text-primary">
          {formatCurrency(budget.estimatedPerPerson)}
        </span>
        <span className="text-xs text-text-muted">
          / {target ? formatCurrency(target) : "—"} per person
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${ratio * 100}%`, backgroundColor: STATUS_BAR_COLOR[budget.status] }}
        />
      </div>
      <p className="mt-1.5 text-xs text-text-secondary">{STATUS_LABEL[budget.status]}</p>
      <p className="mt-0.5 text-xs text-text-muted">
        Estimated group total: {formatCurrency(budget.estimatedTotal)}
      </p>
      {budget.status === "over" && budget.correctionSuggestion && (
        <p className="mt-1.5 text-xs text-primary">{budget.correctionSuggestion}</p>
      )}
    </div>
  );
}
