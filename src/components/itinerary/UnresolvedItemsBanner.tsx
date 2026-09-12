import { AlertTriangle } from "lucide-react";

export function UnresolvedItemsBanner({
  openPollCount,
  unresolvedConflictCount,
}: {
  openPollCount: number;
  unresolvedConflictCount: number;
}) {
  if (openPollCount === 0 && unresolvedConflictCount === 0) return null;

  return (
    <div className="flex items-start gap-2 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-2 text-sm text-[var(--warning)]">
      <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p>
        Review before locking:
        {openPollCount > 0 && <> {openPollCount} open poll{openPollCount === 1 ? "" : "s"}.</>}
        {unresolvedConflictCount > 0 && (
          <> {unresolvedConflictCount} schedule conflict{unresolvedConflictCount === 1 ? "" : "s"} to resolve.</>
        )}
      </p>
    </div>
  );
}
