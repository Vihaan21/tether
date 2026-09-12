import { Star, Check, X, Sunset } from "lucide-react";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import { formatCurrency, formatDuration } from "../../lib/format";
import { acceptRecommendation, dismissRecommendation } from "../../lib/actions";
import type { TripRecommendation } from "../../types/trip";

// The sunset suggestion (SPEC.md Section 12.7/27.1, Phase 5 stretch #1)
// gets its own label so it reads as the specific, contextual suggestion it
// is rather than a generic gap-fill — still just one recommendation card,
// same 1-3-1 pattern (Section 3.1), no added choice overload.
const TYPE_LABEL: Partial<Record<TripRecommendation["type"], string>> = {
  gap_fill: "Gap-fill suggestion",
  sunset: "Sunset suggestion",
  route_choice: "Route suggestion",
  swap: "Swap suggestion",
  budget_alert: "Budget suggestion",
};

export function RecommendationCard({
  tripId,
  recommendation,
}: {
  tripId: string;
  recommendation: TripRecommendation;
}) {
  const rec = recommendation.recommendation as {
    name?: string;
    category?: string;
    costPerPerson?: number;
    detourMinutes?: number;
    rating?: number;
    reviewCount?: number;
    alternatives?: Array<{
      placeId: string;
      name: string;
      category?: string;
      costPerPerson?: number | null;
      detourMinutes?: number;
      rating?: number | null;
      reviewCount?: number | null;
    }>;
  };
  const isActive = recommendation.status === "active";
  // 1-3-1 pattern (SPEC.md Section 3.1): the top pick is the one actionable
  // recommendation. Alternatives are shown for transparency only — they are
  // not independently acceptable, since only the top pick has a server-owned
  // stop-creation path (see docs/PROGRESS.md Section 3 write-boundary note).
  const alternatives = (rec.alternatives ?? []).slice(0, 2);

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1 text-xs uppercase tracking-wide text-text-muted">
            {recommendation.type === "sunset" && (
              <Sunset size={12} className="text-[var(--warning)]" aria-hidden="true" />
            )}
            {TYPE_LABEL[recommendation.type] ?? "Suggestion"}
          </p>
          <h3 className="mt-0.5 text-sm font-semibold text-text-primary">{rec.name ?? "Suggested stop"}</h3>
        </div>
        <Badge tone={isActive ? "primary" : recommendation.status === "accepted" ? "success" : "neutral"}>
          {isActive ? "Suggested" : recommendation.status}
        </Badge>
      </div>

      <div className="mt-2 flex flex-wrap gap-3 text-xs text-text-secondary">
        {rec.rating != null && (
          <span className="flex items-center gap-1">
            <Star size={12} className="text-[var(--warning)]" aria-hidden="true" />
            {rec.rating.toFixed(1)} · {rec.reviewCount?.toLocaleString() ?? "—"} reviews
          </span>
        )}
        <span>{formatCurrency(rec.costPerPerson)}/person</span>
        {rec.detourMinutes != null && <span>{formatDuration(rec.detourMinutes)} detour</span>}
      </div>

      <ul className="mt-2 space-y-0.5">
        {recommendation.explanation.map((line, i) => (
          <li key={i} className="text-xs text-text-secondary">
            {line}
          </li>
        ))}
      </ul>

      {isActive && alternatives.length > 0 && (
        <div className="mt-3 border-t border-border pt-2">
          <p className="text-[11px] uppercase tracking-wide text-text-muted">Also considered</p>
          <ul className="mt-1 space-y-1">
            {alternatives.map((alt) => (
              <li
                key={alt.placeId}
                className="flex items-center justify-between gap-2 text-xs text-text-secondary"
              >
                <span className="truncate">{alt.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-text-muted">
                  {alt.rating != null && (
                    <span className="flex items-center gap-0.5">
                      <Star size={10} className="text-[var(--warning)]" aria-hidden="true" />
                      {alt.rating.toFixed(1)}
                    </span>
                  )}
                  {alt.costPerPerson != null && <span>{formatCurrency(alt.costPerPerson)}/person</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isActive && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => void acceptRecommendation(tripId, recommendation.id)}>
            <Check size={14} />
            Accept
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void dismissRecommendation(tripId, recommendation.id)}
          >
            <X size={14} />
            Dismiss
          </Button>
        </div>
      )}
    </Card>
  );
}
