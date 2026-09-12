import { Star } from "lucide-react";
import { TransportLegRow } from "../timeline/TransportLegRow";
import { formatCurrency, formatTime } from "../../lib/format";
import type { TripStop } from "../../types/trip";

export function FinalStopRow({ stop, isFirst }: { stop: TripStop; isFirst: boolean }) {
  return (
    <div>
      {!isFirst && stop.transportFromPrevious && <TransportLegRow leg={stop.transportFromPrevious} />}
      <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-surface-elevated p-3">
        <div className="min-w-0">
          <p className="text-xs text-text-muted">{formatTime(stop.startTime)} – {formatTime(stop.endTime)}</p>
          <p className="mt-0.5 font-medium text-text-primary">{stop.name}</p>
          {stop.quality.rating != null && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-text-muted">
              <Star size={11} className="text-[var(--warning)]" aria-hidden="true" />
              {stop.quality.rating.toFixed(1)} · {stop.quality.reviewCount?.toLocaleString() ?? "—"} reviews
            </p>
          )}
        </div>
        <span className="shrink-0 text-sm font-medium text-text-primary">
          {formatCurrency(stop.estimatedCostPerPerson)}
        </span>
      </div>
    </div>
  );
}
