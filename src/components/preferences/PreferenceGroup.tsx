import { PreferenceChip } from "./PreferenceChip";
import type { TripPreference } from "../../types/trip";

export function PreferenceGroup({
  title,
  preferences,
  onConfirm,
  onDismiss,
}: {
  title: string;
  preferences: TripPreference[];
  onConfirm: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  if (preferences.length === 0) return null;

  return (
    <div>
      <p className="mb-1.5 text-xs uppercase tracking-wide text-text-muted">{title}</p>
      <div className="flex flex-col gap-1.5">
        {preferences.map((p) => (
          <PreferenceChip
            key={p.id}
            preference={p}
            onConfirm={() => onConfirm(p.id)}
            onDismiss={() => onDismiss(p.id)}
          />
        ))}
      </div>
    </div>
  );
}
