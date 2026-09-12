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

const EXPERIENCE_OPTIONS: Array<{ value: "relaxed" | "balanced" | "packed"; label: string; hint: string }> = [
  { value: "relaxed", label: "Relaxed", hint: "Plenty of downtime, nothing rushed" },
  { value: "balanced", label: "Balanced", hint: "A mix of planned stops and free time" },
  { value: "packed", label: "Packed", hint: "See and do as much as possible" },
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

type Step = 1 | 2 | 3;

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
        selected
          ? "border-primary bg-primary-soft text-primary"
          : "border-border bg-surface-elevated text-text-secondary hover:border-primary/40"
      }`}
    >
      {children}
    </button>
  );
}

function toggle(set: Set<string>, value: string): Set<string> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/**
 * Trip-creation onboarding — asks the trip's first questions (what to do,
 * what kind of experience, what food) right after a location is picked, so
 * the nearby-suggestions list (SuggestionTray, populated via
 * ensureTripSuggestions -> populateSuggestionsNearCenter) is scoped to
 * this group's answers instead of a generic unfiltered sweep. Answers are
 * written as confirmed TripPreference docs (saveOnboardingPreferences);
 * skipping is always allowed since this is a nice-to-have narrowing step,
 * not a blocker to opening the trip.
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
  const [step, setStep] = useState<Step>(1);
  const [activities, setActivities] = useState<Set<string>>(new Set());
  const [experience, setExperience] = useState<"relaxed" | "balanced" | "packed" | null>(null);
  const [food, setFood] = useState<Set<string>>(new Set());
  const [dietary, setDietary] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  function reset() {
    setStep(1);
    setActivities(new Set());
    setExperience(null);
    setFood(new Set());
    setDietary(new Set());
  }

  async function finish() {
    setSaving(true);
    try {
      const entries: Array<{ category: PreferenceCategory; value: string; label: string }> = [];
      for (const value of activities) {
        const opt = ACTIVITY_OPTIONS.find((o) => o.value === value);
        if (opt) entries.push({ category: "interest", value: opt.value, label: opt.label });
      }
      for (const value of food) {
        const opt = FOOD_OPTIONS.find((o) => o.value === value);
        if (opt) entries.push({ category: "interest", value: opt.value, label: opt.label });
      }
      for (const value of dietary) {
        const opt = DIETARY_OPTIONS.find((o) => o.value === value);
        if (opt) entries.push({ category: "constraint", value: opt.value, label: opt.label });
      }
      if (experience) {
        const opt = EXPERIENCE_OPTIONS.find((o) => o.value === experience);
        if (opt) entries.push({ category: "pace", value: opt.value, label: `${opt.label} pace` });
      }

      if (entries.length > 0) {
        await saveOnboardingPreferences(tripId, uid, entries);
      }
      if (experience) {
        await setTripPace(tripId, experience);
      }
    } finally {
      setSaving(false);
      reset();
      onDone();
    }
  }

  function skip() {
    reset();
    onDone();
  }

  return (
    <Modal open={open} onClose={skip} title="A few quick questions">
      <p className="mb-4 -mt-2 text-xs text-text-muted">
        Step {step} of 3 · This tailors the nearby-places list Tether builds for this trip.
      </p>

      {step === 1 && (
        <div>
          <p className="mb-3 text-sm text-text-secondary">What do you want to do on this trip?</p>
          <div className="flex flex-wrap gap-2">
            {ACTIVITY_OPTIONS.map((opt) => (
              <Chip
                key={opt.value}
                selected={activities.has(opt.value)}
                onClick={() => setActivities((s) => toggle(s, opt.value))}
              >
                {opt.label}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <p className="mb-3 text-sm text-text-secondary">What kind of experience are you after?</p>
          <div className="flex flex-col gap-2">
            {EXPERIENCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setExperience(opt.value)}
                aria-pressed={experience === opt.value}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                  experience === opt.value
                    ? "border-primary bg-primary-soft"
                    : "border-border bg-surface-elevated hover:border-primary/40"
                }`}
              >
                <p className="text-sm font-medium text-text-primary">{opt.label}</p>
                <p className="text-xs text-text-muted">{opt.hint}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-3 text-sm text-text-secondary">What food are you into?</p>
            <div className="flex flex-wrap gap-2">
              {FOOD_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  selected={food.has(opt.value)}
                  onClick={() => setFood((s) => toggle(s, opt.value))}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-3 text-xs uppercase tracking-wide text-text-muted">Dietary needs (optional)</p>
            <div className="flex flex-wrap gap-2">
              {DIETARY_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  selected={dietary.has(opt.value)}
                  onClick={() => setDietary((s) => toggle(s, opt.value))}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center justify-between">
        <button type="button" onClick={skip} className="text-xs text-text-muted hover:text-text-secondary">
          Skip
        </button>
        <div className="flex gap-2">
          {step > 1 && (
            <Button variant="secondary" onClick={() => setStep((s) => (s - 1) as Step)} disabled={saving}>
              Back
            </Button>
          )}
          {step < 3 ? (
            <Button onClick={() => setStep((s) => (s + 1) as Step)}>Next</Button>
          ) : (
            <Button onClick={() => void finish()} disabled={saving}>
              {saving ? "Saving…" : "Show recommendations"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
