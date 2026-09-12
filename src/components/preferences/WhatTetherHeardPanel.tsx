import { PreferenceGroup } from "./PreferenceGroup";
import { EmptyState } from "../ui/EmptyState";
import { SkeletonList } from "../ui/Skeleton";
import { confirmPreference, dismissPreference } from "../../lib/actions";
import type { TripPreference, PreferenceCategory } from "../../types/trip";

const CATEGORY_ORDER: Array<{ category: PreferenceCategory; title: string }> = [
  { category: "interest", title: "Interests" },
  { category: "budget", title: "Budget" },
  { category: "transport", title: "Transport" },
  { category: "pace", title: "Pace" },
  { category: "constraint", title: "Constraints" },
];

export function WhatTetherHeardPanel({
  tripId,
  preferences,
  loading,
  currentUid,
}: {
  tripId: string;
  preferences: TripPreference[];
  loading: boolean;
  currentUid: string;
}) {
  const visible = preferences.filter((p) => p.status !== "dismissed");

  if (loading) {
    return <SkeletonList rows={4} />;
  }

  if (visible.length === 0) {
    return (
      <EmptyState
        title="Nothing heard yet"
        description="Preferences the group mentions in chat will show up here for everyone to confirm."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {CATEGORY_ORDER.map(({ category, title }) => (
        <PreferenceGroup
          key={category}
          title={title}
          preferences={visible.filter((p) => p.category === category)}
          onConfirm={(id) => void confirmPreference(tripId, id, currentUid)}
          onDismiss={(id) => void dismissPreference(tripId, id)}
        />
      ))}
    </div>
  );
}
