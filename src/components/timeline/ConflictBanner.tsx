import { AlertTriangle } from "lucide-react";
import type { TripConflict } from "../../types/trip";

const SEVERITY_TONE: Record<TripConflict["severity"], string> = {
  info: "border-border bg-surface-elevated text-text-secondary",
  warning: "border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]",
  blocking: "border-danger/40 bg-danger-soft text-danger",
};

export function ConflictBanner({ conflict }: { conflict: TripConflict }) {
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${SEVERITY_TONE[conflict.severity]}`}>
      <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <p>{conflict.explanation}</p>
    </div>
  );
}
