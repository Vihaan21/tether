import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { applyDraft, proposeDrafts, type DraftOffer } from "../../lib/actions";
import { dayDate, formatCurrency, formatDuration, formatTime, formatWeekday } from "../../lib/format";
import { announce, attempt } from "../../lib/notify";
import { dayColor, inWords } from "../../lib/plan";
import type { Draft, DraftStyle } from "../../../functions/src/services/analysis/draftPlan";
import type { Trip, TripPreference } from "../../types/trip";

const STYLE: Record<DraftStyle, string> = { best: "Best fit", cheapest: "Cheaper", closest: "Less travel" };

/** Shown while some days are empty. Drafting is always the group's call, never automatic. */
export function DraftPlan({ trip, days, preferences, uid }: { trip: Trip; days: number[]; preferences: TripPreference[]; uid: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState<DraftOffer | null>(null);
  const wishes = [...new Set(preferences.filter((p) => p.status === "confirmed").map((p) => p.label))].map((l) => l.charAt(0).toLowerCase() + l.slice(1));
  const names = days.map((d) => formatWeekday(dayDate(trip.startDate, d)));
  const where = names.length > 3 ? `${names.length} days` : inWords(names);

  async function propose() {
    setBusy(true);
    setError(null);
    try {
      const next = await proposeDrafts(trip.id, trip.timeZone);
      if (next.drafts.length === 0) setError("Nothing nearby fits everything the group asked for. Loosen a preference and try again.");
      else setOffer(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't draft a plan. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="draft" aria-label="Draft a plan" className="arrive flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card border border-primary/50 bg-primary-soft px-5 py-4">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="text-lg font-bold">Want a head start on {where}?</h2>
        <p className="mt-0.5 text-[15px] text-text-secondary">
          {wishes.length > 0
            ? `Tether can draft it around ${inWords(wishes.length > 4 ? [...wishes.slice(0, 3), "the rest of your list"] : wishes)}.`
            : "Tether can draft a crowd-pleaser now. It gets better once people say what they like in the chat."}
        </p>
        {error && (
          <p role="alert" className="mt-1.5 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
      <Button disabled={busy} onClick={() => void propose()}>
        <Sparkles size={16} aria-hidden="true" /> {busy ? "Drafting" : days.length === 1 ? "Draft the day" : "Draft a plan"}
      </Button>
      {offer && <DraftPicker trip={trip} uid={uid} offer={offer} onClose={() => setOffer(null)} />}
    </section>
  );
}

function DraftPicker({ trip, uid, offer, onClose }: { trip: Trip; uid: string; offer: DraftOffer; onClose: () => void }) {
  const [style, setStyle] = useState<DraftStyle>(offer.drafts[0].style);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = offer.drafts.find((d) => d.style === style)!;

  async function use() {
    setSaving(true);
    setError(null);
    try {
      const undo = await applyDraft(trip.id, uid, offer, draft);
      announce(`Added ${draft.stops.length} stops to the plan`, { label: "Undo", run: () => attempt(undo(), "Couldn't undo that. Try again.") });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add that plan. Try again.");
      setSaving(false);
    }
  }

  return (
    <Modal open wide onClose={onClose} title="Pick a starting point">
      {offer.drafts.length > 1 && (
        <fieldset className="grid gap-2 sm:grid-cols-3">
          <legend className="sr-only">Plans</legend>
          {offer.drafts.map((d) => (
            <label
              key={d.style}
              className={`cursor-pointer rounded-xl border px-3.5 py-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                d.style === style ? "border-primary bg-primary-soft" : "border-border hover:border-text-muted/60"
              }`}
            >
              <input type="radio" name="draft" className="sr-only" checked={d.style === style} onChange={() => setStyle(d.style)} />
              <span className="block text-[15px] font-bold">{STYLE[d.style]}</span>
              <span className="block text-sm tabular-nums text-text-secondary">
                {formatCurrency(Math.round(d.costPerPerson))} each, {formatDuration(d.travelMinutes)} of travel
              </span>
              <span className="mt-1 block text-sm text-text-muted">{d.tradeoff || "Tether's pick"}</span>
            </label>
          ))}
        </fieldset>
      )}

      <DraftDays trip={trip} draft={draft} />

      {draft.missing.length > 0 && (
        <p className="mt-4 text-sm text-warning">Not in this plan: {inWords(draft.missing.map((m) => m.toLowerCase()))}.</p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 -mb-5 mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-5 py-3">
        <p className="mr-auto hidden text-sm text-text-muted sm:block">You can move, swap or remove any of it.</p>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={saving} onClick={() => void use()}>
          {saving ? "Adding" : "Use this plan"}
        </Button>
      </div>
    </Modal>
  );
}

function DraftDays({ trip, draft }: { trip: Trip; draft: Draft }) {
  const days = [...new Set(draft.stops.map((s) => s.day))];
  return (
    <div className="mt-5 grid gap-x-6 gap-y-5 sm:max-h-[46dvh] sm:grid-cols-2 sm:overflow-y-auto" tabIndex={0} role="group" aria-label="Stops in this plan">
      {days.map((day) => (
        <section key={day}>
          <h3 className="flex items-center gap-2 text-[15px] font-bold">
            <span className="h-3 w-3 rounded-full border-[3px]" style={{ borderColor: dayColor(day) }} aria-hidden="true" />
            {formatWeekday(dayDate(trip.startDate, day))}
          </h3>
          <ol className="ml-[5px] mt-1.5 border-l-2 pl-4" style={{ borderColor: dayColor(day) }}>
            {draft.stops
              .filter((s) => s.day === day)
              .map((s) => (
                <li key={s.placeId} className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-2 py-1.5">
                  <span className="text-sm tabular-nums text-text-secondary">{formatTime(s.startTime)}</span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold leading-snug">{s.name}</span>
                    <span className="block text-sm text-text-muted">{s.reasons[0]}</span>
                  </span>
                </li>
              ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
