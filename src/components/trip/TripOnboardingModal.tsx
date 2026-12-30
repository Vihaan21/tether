import { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { dismissPreference, saveOnboardingPreferences, setTripPace } from "../../lib/actions";
import { currentPreferences, ownerOf } from "../../../functions/src/services/analysis/placeFit";
import { formatCurrency } from "../../lib/format";
import type { PreferenceCategory, TripPreference } from "../../types/trip";

// Tag vocabulary matches INTEREST_TAG_TO_SEARCH_CATEGORY in
// functions/src/services/analysis/suggestionsAnalysis.ts — the `value`
// here is what narrows which place categories get searched for this trip,
// not just display copy. Keep the two in sync if either changes.
const ACTIVITY_OPTIONS = [
  { value: "sightseeing", label: "Sightseeing & culture" },
  { value: "museum", label: "Museums" },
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
  { value: "food", label: "Great food" },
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
 * What one person wants, without having to phrase it in the chat. Asked once
 * after a trip is created (skippable) and open any time from the trip room,
 * where it starts from what the group has already confirmed.
 */
export function TripOnboardingModal({
  open,
  tripId,
  uid,
  confirmed,
  currentPace,
  onDone,
}: {
  open: boolean;
  tripId: string;
  uid: string;
  /** Only in the trip room. */
  confirmed?: TripPreference[];
  currentPace?: Pace;
  onDone: () => void;
}) {
  const editing = confirmed !== undefined;
  const already = (category: PreferenceCategory) => (confirmed ?? []).filter((p) => p.status === "confirmed" && p.category === category);
  const [interests, setInterests] = useState(() => new Set(already("interest").map((p) => String(p.value))));
  const [dietary, setDietary] = useState(() => new Set(already("constraint").map((p) => String(p.value))));
  const [pace, setPace] = useState<Pace | null>(currentPace ?? null);
  const mine = already("budget").filter((p) => (ownerOf(p) ?? (p.confirmedBy.includes(uid) ? uid : null)) === uid);
  const current = currentPreferences(confirmed ?? []);
  const others = already("budget").filter((p) => !mine.includes(p) && current.includes(p)).map((p) => Number(p.value));
  const latest = mine.filter((p) => current.includes(p));
  const startBudget = latest.length ? String(Math.min(...latest.map((p) => Number(p.value)))) : "";
  const [budget, setBudget] = useState(startBudget);

  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // Saved before the room opens: the first nearby places are chosen from these answers.
  async function finish() {
    const entries: Array<{ category: PreferenceCategory; value: string | number; label: string }> = [
      ...[...ACTIVITY_OPTIONS, ...FOOD_OPTIONS]
        .filter((o) => interests.has(o.value) && !already("interest").some((p) => p.value === o.value))
        .map((o) => ({ category: "interest" as const, ...o })),
      ...DIETARY_OPTIONS.filter((o) => dietary.has(o.value) && !already("constraint").some((p) => p.value === o.value)).map((o) => ({ category: "constraint" as const, ...o })),
      ...(budget !== startBudget && Number(budget) > 0
        ? [{ category: "budget" as const, value: Number(budget), label: `~$${Number(budget)}/day per person` }]
        : []),
      ...PACE_OPTIONS.filter((o) => o.value === pace && pace !== currentPace).map((o) => ({
        category: "pace" as const,
        value: o.value,
        label: `${o.label} pace`,
      })),
    ];
    const known = new Set([...ACTIVITY_OPTIONS, ...FOOD_OPTIONS, ...DIETARY_OPTIONS].map((o) => o.value));
    const dropped = [
      ...already("interest").filter((p) => known.has(String(p.value)) && !interests.has(String(p.value))),
      ...already("constraint").filter((p) => known.has(String(p.value)) && !dietary.has(String(p.value))),
      ...(budget !== startBudget ? mine : []),
      ...(pace !== currentPace ? already("pace") : []),
    ];
    setSaving(true);
    setFailed(false);
    try {
      await Promise.all([
        ...dropped.map((p) => dismissPreference(tripId, p.id)),
        entries.length ? saveOnboardingPreferences(tripId, uid, entries) : undefined,
        pace && pace !== currentPace ? setTripPace(tripId, pace) : undefined,
      ]);
      onDone();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onDone} title={editing ? "What should this trip respect?" : "What are you into?"}>
      <div className="flex flex-col gap-5">
        <Choices legend="Things to do" options={ACTIVITY_OPTIONS} selected={interests} onToggle={(v) => setInterests((s) => toggled(s, v))} />
        <Choices legend="Food" options={FOOD_OPTIONS} selected={interests} onToggle={(v) => setInterests((s) => toggled(s, v))} />
        <Choices legend="Dietary needs" options={DIETARY_OPTIONS} selected={dietary} onToggle={(v) => setDietary((s) => toggled(s, v))} />
        <div>
          <label htmlFor="daily-budget" className="text-[15px] font-bold">
            Budget per person, per day
          </label>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-text-secondary">$</span>
            <input
              id="daily-budget"
              type="number"
              inputMode="numeric"
              min={1}
              max={5000}
              step={1}
              className="field w-32"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="No limit"
            />
          </div>
          <p className="mt-1.5 text-sm text-text-muted">
            {others.length > 0
              ? `Someone else set ${formatCurrency(Math.min(...others))}. Tether plans to the lowest limit.`
              : "If several people set one, Tether plans to the lowest."}
          </p>
        </div>
        <Choices legend="Pace" options={PACE_OPTIONS} selected={new Set(pace ? [pace] : [])} onToggle={(v) => setPace(v === pace ? null : v)} />
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-sm text-danger">
          Your answers didn't save. Try again, or tell Tether in the chat.
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {editing ? "Cancel" : "Skip"}
        </Button>
        <Button disabled={saving} onClick={() => void finish()}>
          {editing ? "Save" : "Open the trip"}
        </Button>
      </div>
    </Modal>
  );
}
