import { Ship, Train, Car, Bike, Footprints, Navigation } from "lucide-react";
import { formatCurrency, formatDuration } from "../../lib/format";
import type { TransportLeg } from "../../types/trip";

const MODE_ICON: Record<TransportLeg["mode"], typeof Ship> = {
  walk: Footprints,
  transit: Train,
  uber: Car,
  rental_car: Car,
  bike: Bike,
  ferry: Ship,
  other: Navigation,
};

export function TransportLegRow({ leg }: { leg: TransportLeg }) {
  const Icon = MODE_ICON[leg.mode];

  return (
    <div className="ml-3.5 flex items-center gap-2 border-l border-dashed border-border py-1.5 pl-4 text-xs text-text-muted">
      <Icon size={13} aria-hidden="true" />
      <span>{leg.label}</span>
      <span>·</span>
      <span>{formatDuration(leg.durationMinutes)}</span>
      {leg.estimatedCostPerPerson != null && leg.estimatedCostPerPerson > 0 && (
        <>
          <span>·</span>
          <span>{formatCurrency(leg.estimatedCostPerPerson)}/person</span>
        </>
      )}
      {leg.scenic && <span className="text-primary">· scenic</span>}
    </div>
  );
}
