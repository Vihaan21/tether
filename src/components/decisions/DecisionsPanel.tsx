import { ArrowRight, Check, Star } from "lucide-react";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { HeardChip } from "../chat/ChatPanel";
import { useTripPollVotes } from "../../hooks/useTripPollVotes";
import { acceptRecommendation, dismissRecommendation, restoreRecommendation, votePoll } from "../../lib/actions";
import { formatCurrency, formatDuration } from "../../lib/format";
import { announce, attempt, attemptWithUndo } from "../../lib/notify";
import { inWords } from "../../lib/plan";
import { unmetWishes } from "../../../functions/src/services/analysis/draftPlan";
import { BudgetHelp } from "./BudgetHelp";
import type {
  PreferenceCategory,
  TripAnalysis,
  TripConflict,
  TripPoll,
  TripPreference,
  TripRecommendation,
  TripStop,
} from "../../types/trip";

type Props = {
  tripId: string;
  uid: string;
  memberIds: string[];
  names: Record<string, string>;
  polls: TripPoll[];
  recommendations: TripRecommendation[];
  conflicts: TripConflict[];
  stops: TripStop[];
  preferences: TripPreference[];
  onShowStop: (stopId: string) => void;
  onEditWishes: () => void;
  analysis: TripAnalysis | null;
};

export function DecisionsPanel(props: Props) {
  const { tripId, uid, polls, recommendations, conflicts, stops, preferences, onShowStop, onEditWishes } = props;
  const open = polls.filter((p) => p.status === "open");
  const settled = polls.filter((p) => p.status !== "open");
  // One suggestion at a time (SPEC 3.1). The next appears once this one is decided.
  const suggestion = recommendations.find((r) => r.status === "active");
  const waiting = conflicts.filter((c) => !c.resolved);
  const budget = props.analysis?.budget;
  const over = budget?.status === "over" && budget.targetPerPerson ? budget.estimatedPerPerson - budget.targetPerPerson : 0;
  const count = open.length + waiting.length + (suggestion ? 1 : 0) + (over > 0 ? 1 : 0);

  return (
    <section aria-label="Decisions" className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
        <h2 className="text-base font-bold">Decisions</h2>
        <span className="text-sm text-text-muted">{count === 0 ? "all settled" : `${count} waiting`}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {waiting.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onShowStop(c.affectedStopIds[c.affectedStopIds.length - 1])}
            className="flex w-full items-center justify-between gap-3 border-b border-border bg-danger-soft/50 px-4 py-3 text-left hover:bg-danger-soft"
          >
            <span>
              <span className="block text-[15px] font-bold text-text-primary">
                {stops.find((s) => s.id === c.affectedStopIds[c.affectedStopIds.length - 1])?.name ?? "A stop"} needs
                adjustment
              </span>
              <span className="text-sm text-text-secondary">
                {c.severity === "info"
                  ? "The connection is tight"
                  : (c.availableGapMinutes ?? 0) < 0
                    ? "It starts before the last one ends"
                    : "There isn't enough time to get there"}
              </span>
            </span>
            <ArrowRight size={16} className="shrink-0 text-danger" aria-hidden="true" />
          </button>
        ))}

        {over > 0 && <BudgetHelp key={Math.round(over)} tripId={tripId} over={over} stops={stops} />}

        {open.map((poll) => (
          <Poll key={poll.id} {...props} poll={poll} />
        ))}
        {suggestion && <Suggestion key={suggestion.id} tripId={tripId} rec={suggestion} onShowStop={onShowStop} />}
        {settled.map((poll) => (
          <Poll key={poll.id} {...props} poll={poll} />
        ))}
        {count === 0 && settled.length === 0 && (
          <p className="px-4 py-6 text-[15px] text-text-secondary">
            Nothing needs the group right now. Tether only asks when there's a real tradeoff.
          </p>
        )}

        <Heard tripId={tripId} uid={uid} preferences={preferences} stops={stops} onEdit={onEditWishes} />
      </div>
    </section>
  );
}

function Poll({ tripId, uid, memberIds, names, poll }: Props & { poll: TripPoll }) {
  const { votes } = useTripPollVotes(tripId, poll.id);
  const mine = votes.find((v) => v.uid === uid)?.optionId;
  const isOpen = poll.status === "open";

  if (!isOpen) {
    const winner = poll.options.find((o) => o.id === poll.resolutionOptionId);
    return (
      <div className="arrive flex gap-3 border-b border-border px-4 py-4">
        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success text-on-primary">
          <Check size={13} strokeWidth={3} aria-hidden="true" />
        </span>
        <div>
          <p className="text-[15px] font-bold">{winner ? `${winner.title} it is` : "No clear winner"}</p>
          <p className="text-sm text-text-secondary">{poll.question}</p>
        </div>
      </div>
    );
  }

  return (
    <article className="border-b border-border px-4 py-4">
      <h3 className="text-base font-bold leading-snug">{poll.question}</h3>
      <div className="mt-3 flex flex-col gap-2">
        {poll.options.slice(0, 3).map((o) => {
          const voters = votes.filter((v) => v.optionId === o.id);
          const selected = mine === o.id;
          const recommended = o.id === poll.recommendedOptionId;
          return (
            <button
              key={o.id}
              type="button"
              disabled={o.isBlocked}
              aria-pressed={selected}
              onClick={() => attempt(votePoll(tripId, poll.id, uid, o.id), "Your vote didn't save. Try again.")}
              className={`rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-50 ${
                selected ? "border-primary bg-primary-soft" : "border-border hover:border-text-muted/60 hover:bg-surface-hover"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-bold">{o.title}</span>
                <span className="flex -space-x-1.5">
                  {voters.map((v) => (
                    <Avatar key={v.uid} name={names[v.uid] ?? "Traveler"} size={20} />
                  ))}
                  <span className="sr-only">
                    {voters.length} vote{voters.length === 1 ? "" : "s"}
                  </span>
                </span>
              </span>
              <span className="mt-0.5 block text-sm tabular-nums text-text-secondary">
                {formatCurrency(o.costPerPerson)} each, {formatDuration(o.durationMinutes)}
              </span>
              <span className="mt-1 block text-sm text-text-secondary">
                {o.isBlocked ? o.blockReason : recommended ? o.rationale.join(". ") + "." : o.impact.experience + "."}
              </span>
              {recommended && <span className="mt-1 block text-sm font-bold text-primary">Tether's pick</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-sm text-text-muted">
        {votes.length} of {memberIds.length} voted.{" "}
        {mine ? "You can change your vote until it settles." : "Majority wins."}
      </p>
    </article>
  );
}

function Suggestion({ tripId, rec, onShowStop }: { tripId: string; rec: TripRecommendation; onShowStop: (id: string) => void }) {
  const place = rec.recommendation as {
    name?: string;
    costPerPerson?: number | null;
    rating?: number | null;
    reviewCount?: number | null;
    detourMinutes?: number | null;
    alternatives?: Array<{ placeId: string; name: string; costPerPerson?: number | null; rating?: number | null; lat?: number }>;
  };
  const others = (place.alternatives ?? []).filter((o) => o.lat != null).slice(0, 2);
  function accept(name = "the stop", chosenPlaceId?: string) {
    attempt(acceptRecommendation(tripId, rec.id, chosenPlaceId), "Couldn't add that stop. Try again.");
    announce(`Added ${name}`, { label: "Show", run: () => onShowStop(`stop-from-${rec.id}`) });
  }
  // The rating line repeats what the row above already shows.
  const reasons = rec.explanation.filter((line) => !/^\d(\.\d)?\/5 /.test(line));
  return (
    <article className="arrive border-b border-border px-4 py-4">
      <h3 className="text-base font-bold leading-snug">
        {rec.type === "sunset" ? `Catch the sunset at ${place.name}?` : `Add ${place.name ?? "this stop"}?`}
      </h3>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm tabular-nums text-text-secondary">
        {place.rating != null && (
          <span className="inline-flex items-center gap-1">
            <Star size={13} className="-translate-y-px fill-current text-text-primary" aria-hidden="true" />
            {place.rating.toFixed(1)} from {place.reviewCount?.toLocaleString() ?? 0} reviews
          </span>
        )}
        <span>{formatCurrency(place.costPerPerson)}</span>
      </p>
      <p className="mt-2 text-[15px] text-text-secondary">{reasons.map((r) => r.replace(/\.$/, "")).join(". ")}.</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => accept(place.name)}>
          Add to plan
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => attemptWithUndo(dismissRecommendation(tripId, rec.id), `Skipped ${place.name}`, () => restoreRecommendation(tripId, rec.id), "Couldn't skip that. Try again.")}
        >
          Skip
        </Button>
      </div>
      {others.length > 0 && (
        <div className="mt-3">
          <p className="text-sm text-text-muted">Or go here instead</p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {others.map((o) => (
              <li key={o.placeId}>
                <button
                  type="button"
                  onClick={() => accept(o.name, o.placeId)}
                  aria-label={`Add ${o.name} instead`}
                  className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2 text-left hover:border-text-muted/60 hover:bg-surface-hover"
                >
                  <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{o.name}</span>
                  <span className="shrink-0 text-sm tabular-nums text-text-secondary">
                    {o.rating != null && `${o.rating.toFixed(1)}, `}
                    {formatCurrency(o.costPerPerson)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

const GROUPS: Array<[PreferenceCategory, string]> = [
  ["constraint", "Must respect"],
  ["interest", "Want to do"],
  ["transport", "Getting around"],
  ["budget", "Budget"],
  ["pace", "Pace"],
];

function Heard({ tripId, uid, preferences, stops, onEdit }: { tripId: string; uid: string; preferences: TripPreference[]; stops: TripStop[]; onEdit: () => void }) {
  const missing = stops.length > 0 ? unmetWishes(stops, preferences) : [];
  // Two people can ask for the same thing. List it once, confirmed version first.
  const visible = preferences
    .filter((p) => p.status !== "dismissed")
    .sort((a, b) => Number(b.status === "confirmed") - Number(a.status === "confirmed"))
    .filter((p, i, all) => all.findIndex((q) => q.category === p.category && q.value === p.value) === i);
  return (
    <div className="px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-bold">What Tether heard</h3>
        <button type="button" onClick={onEdit} className="-mr-2 h-8 rounded-md px-2 text-sm font-semibold text-primary hover:bg-surface-hover">
          Add or change
        </button>
      </div>
      {visible.length === 0 ? (
        <p className="mt-1 text-[15px] text-text-secondary">Preferences from the chat show up here to confirm or remove.</p>
      ) : (
        <dl className="mt-2 flex flex-col gap-3">
          {GROUPS.map(([category, title]) => {
            const items = visible.filter((p) => p.category === category);
            if (items.length === 0) return null;
            return (
              <div key={category}>
                <dt className="text-sm text-text-muted">{title}</dt>
                <dd>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {items.map((p) => (
                      <HeardChip key={p.id} preference={p} tripId={tripId} uid={uid} />
                    ))}
                  </ul>
                  {category === "interest" && missing.length > 0 && (
                    <p className="mt-1.5 text-sm text-warning">Not in the plan yet: {inWords(missing.map((p) => p.label.toLowerCase()))}.</p>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}
