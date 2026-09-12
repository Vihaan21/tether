import { Badge } from "../ui/Badge";
import type { TripPreference } from "../../types/trip";

export function ConstraintChipList({ preferences }: { preferences: TripPreference[] }) {
  const constraints = preferences.filter(
    (p) => p.category === "constraint" && p.status !== "dismissed",
  );

  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-text-muted">Constraints</p>
      {constraints.length === 0 ? (
        <p className="mt-2 text-xs text-text-muted">No hard constraints yet.</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {constraints.map((c) => (
            <Badge key={c.id} tone={c.status === "confirmed" ? "primary" : "neutral"}>
              {c.label}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
