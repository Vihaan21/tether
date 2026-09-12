import { Star } from "lucide-react";
import { Badge } from "../ui/Badge";
import { formatCurrency, formatDuration } from "../../lib/format";
import type { PollOption } from "../../types/trip";

const IMPACT_LABEL: Record<PollOption["impact"]["budget"], string> = {
  lower: "Lowers cost",
  neutral: "Neutral cost",
  higher: "Raises cost",
};

export function PollOptionRow({
  option,
  isRecommended,
  isSelected,
  voteCount,
  onSelect,
  disabled,
}: {
  option: PollOption;
  isRecommended: boolean;
  isSelected: boolean;
  voteCount: number;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled || option.isBlocked}
      aria-pressed={isSelected}
      className={`w-full rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        isSelected
          ? "border-primary bg-primary-soft/50"
          : "border-border bg-surface-elevated hover:border-primary/50"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-medium text-text-primary">{option.title}</span>
          {isRecommended && <Badge tone="primary">Recommended</Badge>}
        </div>
        <Badge tone="neutral">
          {voteCount} vote{voteCount === 1 ? "" : "s"}
        </Badge>
      </div>
      {option.subtitle && <p className="mt-0.5 text-xs text-text-secondary">{option.subtitle}</p>}

      <div className="mt-2 flex flex-wrap gap-3 text-xs text-text-secondary">
        <span>{formatCurrency(option.costPerPerson)}/person</span>
        <span>{formatDuration(option.durationMinutes)}</span>
        <span className="text-text-muted">{IMPACT_LABEL[option.impact.budget]}</span>
      </div>

      {option.isBlocked ? (
        <p className="mt-2 text-xs text-danger">{option.blockReason ?? "Blocked by a hard constraint."}</p>
      ) : (
        <ul className="mt-2 space-y-0.5">
          {option.rationale.slice(0, 2).map((reason, i) => (
            <li key={i} className="flex items-start gap-1.5 text-xs text-text-secondary">
              <Star size={11} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              {reason}
            </li>
          ))}
        </ul>
      )}
    </button>
  );
}
