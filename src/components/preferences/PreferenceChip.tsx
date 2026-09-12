import { Check, X } from "lucide-react";
import { DEMO_MEMBER_NAMES } from "../../data/mockTripData";
import type { TripPreference } from "../../types/trip";

export function PreferenceChip({
  preference,
  onConfirm,
  onDismiss,
}: {
  preference: TripPreference;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const sourceName =
    preference.proposedBy === "thirdFriend"
      ? "Tether"
      : (DEMO_MEMBER_NAMES[preference.proposedBy] ?? "a member");
  const isSuggested = preference.status === "suggested";
  const isDismissed = preference.status === "dismissed";

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
        isDismissed
          ? "border-border bg-surface opacity-50"
          : isSuggested
            ? "border-border bg-surface-elevated"
            : "border-primary/30 bg-primary-soft/50"
      }`}
    >
      <div className="min-w-0">
        <p className="truncate font-medium text-text-primary">{preference.label}</p>
        <p className="text-xs text-text-muted">
          From {sourceName}'s message
          {isSuggested && preference.confidence != null && preference.confidence < 0.85 && (
            <> · Tether is not fully sure</>
          )}
        </p>
      </div>
      {!isDismissed && (
        <div className="flex shrink-0 gap-1">
          {preference.status !== "confirmed" && (
            <button
              aria-label={`Confirm ${preference.label}`}
              title="Confirm"
              onClick={onConfirm}
              className="rounded-md p-1.5 text-[var(--success)] hover:bg-[var(--success)]/15"
            >
              <Check size={14} />
            </button>
          )}
          <button
            aria-label={`Dismiss ${preference.label}`}
            title="Dismiss"
            onClick={onDismiss}
            className="rounded-md p-1.5 text-text-muted hover:bg-danger-soft hover:text-danger"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
