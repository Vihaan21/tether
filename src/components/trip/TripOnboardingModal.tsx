import { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { saveOnboardingPreferences, setTripPace } from "../../lib/actions";
import type { PreferenceCategory } from "../../types/trip";

// Tag vocabulary matches INTEREST_TAG_TO_SEARCH_CATEGORY in
// functions/src/services/analysis/suggestionsAnalysis.ts — the `value`
// here is what narrows which place categories get searched for this trip,
// not just display copy. Keep the two in sync if either changes.
const ACTIVITY_OPTIONS = [
  { value: "sightseeing", label: "Sightseeing & culture" },
  { value: "outdoors", label: "Outdoors & nature" },
  { value: "shopping", label: "Shopping" },
  { value: "local_markets", label: "Local markets" },
  { value: "nightlife", label: "Nightlife" },
  { value: "relaxation", label: "Relaxation" },
];

type Pace = "relaxed" | "balanced" | "packed";
const PACE_OPTIONS: Array<{ value: Pace; label: string }> = [
  { value: "relaxed", label: "Relaxed" },
  { value: "balanced", label: "Balanced" },
  { value: "packed", label: "Packed" },
];

const FOOD_OPTIONS = [
  { value: "local_cuisine", label: "Local cuisine" },
  { value: "street_food", label: "Street food" },
  { value: "fine_dining", label: "Fine dining" },
  { value: "cafes_desserts", label: "Cafés & desserts" },
];

const DIETARY_OPTIONS = [
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
];

function Choices<T extends string>({
  legend,
  options,
  selected,
  onToggle,
}: {
  legend: string;
  options: Array<{ value: T; label: string }>;
  selected: Set<T>;
  onToggle: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[15px] font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected.has(o.value)}
            onClick={() => onToggle(o.value)}
            className={`h-9 rounded-full border px-3.5 text-[15px] transition-colors ${
              selected.has(o.value)
                ? "border-primary bg-primary text-on-primary"
                : "border-border text-text-secondary hover:border-text-muted/60 hover:text-text-primary"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function toggled<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

/**
 * Asked once, right after a trip is created. Answers are saved as confirmed
 * preferences and narrow which places Tether searches for. Skippable.
 */
export function TripOnboardingModal({
  open,
  tripId,
  uid,
  onDone,
}: {
  open: boolean;
  tripId: string;
  uid: string;
  onDone: () => void;
}) {
  const [interests, setInterests] = useState<Set<string>>(new Set());
  const [dietary, setDietary] = useState<Set<string>>(new Set());
  const [pace, setPace] = useState<Pace | null>(null);

  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // Saved before the room opens: the first nearby places are chosen from these answers.
  async function finish() {
    const entries: Array<{ category: PreferenceCategory; value: string; label: string }> = [
      ...[...ACTIVITY_OPTIONS, ...FOOD_OPTIONS]
        .filter((o) => interests.has(o.value))
        .map((o) => ({ category: "interest" as const, ...o })),
      ...DIETARY_OPTIONS.filter((o) => dietary.has(o.value)).map((o) => ({ category: "constraint" as const, ...o })),
      ...PACE_OPTIONS.filter((o) => o.value === pace).map((o) => ({
        category: "pace" as const,
        value: o.value,
        label: `${o.label} pace`,
      })),
    ];
    setSaving(true);
    setFailed(false);
    try {
      await Promise.all([saveOnboardingPreferences(tripId, uid, entries), pace ? setTripPace(tripId, pace) : undefined]);
      onDone();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onDone} title="What are you into?">
      <div className="flex flex-col gap-5">
        <Choices legend="Things to do" options={ACTIVITY_OPTIONS} selected={interests} onToggle={(v) => setInterests((s) => toggled(s, v))} />
        <Choices legend="Food" options={FOOD_OPTIONS} selected={interests} onToggle={(v) => setInterests((s) => toggled(s, v))} />
        <Choices legend="Dietary needs" options={DIETARY_OPTIONS} selected={dietary} onToggle={(v) => setDietary((s) => toggled(s, v))} />
        <Choices legend="Pace" options={PACE_OPTIONS} selected={new Set(pace ? [pace] : [])} onToggle={(v) => setPace(v === pace ? null : v)} />
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-sm text-danger">
          Your answers didn't save. Try again, or skip and tell Tether in the chat.
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Skip
        </Button>
        <Button disabled={saving} onClick={() => void finish()}>
          Open the trip
        </Button>
      </div>
    </Modal>
  );
}
