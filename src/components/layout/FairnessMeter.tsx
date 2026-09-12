import type { TripAnalysis } from "../../types/trip";

/**
 * SPEC.md Section 27.2 — preference fairness meter.
 * A gentle completeness check only. Never a competitive score between
 * friends: this component renders the aggregate sentence and a single
 * shared bar, not per-member rankings.
 */
export function FairnessMeter({ fairness }: { fairness: TripAnalysis["fairness"] | null }) {
  if (!fairness || fairness.totalMembers === 0) {
    return (
      <div>
        <p className="text-xs uppercase tracking-wide text-text-muted">Group balance</p>
        <p className="mt-2 text-sm text-text-muted">Not calculated yet.</p>
      </div>
    );
  }

  const ratio = Math.min(1, fairness.representedCount / fairness.totalMembers);

  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-text-muted">Group balance</p>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="text-lg font-semibold text-text-primary">
          {fairness.representedCount}/{fairness.totalMembers}
        </span>
        <span className="text-xs text-text-muted">travelers represented</span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-text-secondary">{fairness.summary}</p>
    </div>
  );
}
