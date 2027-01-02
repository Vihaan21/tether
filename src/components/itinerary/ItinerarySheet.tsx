import { CalendarPlus, Copy, Printer } from "lucide-react";
import { dayDate, formatCurrency, formatDateRange, formatDuration, formatShortDate, formatTime, formatWeekday } from "../../lib/format";
import { downloadCalendar } from "../../lib/calendar";
import { itineraryText, mapLink } from "../../lib/share";
import { announce } from "../../lib/notify";
import { MODE_LABEL, stopsOnDay } from "../../lib/plan";
import type { Trip, TripAnalysis, TripConflict, TripPoll, TripStop } from "../../types/trip";

/** The plan as printed matter: ink on white, one timetable per day. Prints cleanly. */
export function ItinerarySheet({
  trip,
  stops,
  polls,
  conflicts,
  analysis,
  memberNames,
}: {
  trip: Trip;
  stops: TripStop[];
  polls: TripPoll[];
  conflicts: TripConflict[];
  analysis: TripAnalysis | null;
  memberNames: string[];
}) {
  const planned = stops.filter((s) => s.status === "confirmed" || s.status === "proposed");
  const days = [...new Set(planned.map((s) => s.day))].sort((a, b) => a - b);
  const openPolls = polls.filter((p) => p.status === "open").length;
  const openConflicts = conflicts.filter((c) => !c.resolved && c.severity !== "info").length;
  const reasons = analysis?.preferenceSummary.slice(0, 5) ?? [];

  async function copy() {
    const text = itineraryText(trip, planned);
    try {
      await navigator.clipboard.writeText(text);
      announce("Copied. Paste it in the group chat");
    } catch {
      window.prompt("Copy the plan", text);
    }
  }

  const action =
    "no-print inline-flex h-9 items-center gap-1.5 rounded-lg border border-rule px-3 text-sm font-semibold text-ink hover:border-ink-soft";

  return (
    <article className="print-sheet mx-auto max-w-3xl rounded-card bg-paper px-5 py-7 text-ink sm:px-10 sm:py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight">{trip.name}</h2>
          <p className="mt-1 text-base text-ink-soft">
            {trip.destination}, {formatDateRange(trip.startDate, trip.endDate)}
          </p>
          <p className="text-base text-ink-soft">{memberNames.join(", ")}</p>
        </div>
        {planned.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={action} onClick={() => void copy()}>
              <Copy size={15} aria-hidden="true" /> Copy as text
            </button>
            <button type="button" className={action} onClick={() => downloadCalendar(trip, planned)}>
              <CalendarPlus size={15} aria-hidden="true" /> Add to calendar
            </button>
            <button type="button" className={action} onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" /> Print
            </button>
          </div>
        )}
      </header>

      {(openPolls > 0 || openConflicts > 0) && (
        <p className="mt-6 rounded-lg bg-[#FFF3D1] px-4 py-3 text-[15px] text-ink">
          <strong>Review before locking:</strong>{" "}
          {[
            openConflicts > 0 && `${openConflicts} connection${openConflicts === 1 ? "" : "s"} that won't work`,
            openPolls > 0 && `${openPolls} open vote${openPolls === 1 ? "" : "s"}`,
          ]
            .filter(Boolean)
            .join(" and ")}
          .
        </p>
      )}

      {planned.length === 0 && (
        <p className="mt-8 text-base text-ink-soft">Nothing is planned yet. Stops you add to the plan are printed here.</p>
      )}

      {days.map((day) => {
        const list = stopsOnDay(planned, day);
        const date = dayDate(trip.startDate, day);
        return (
          <section key={day} className="mt-8 break-inside-avoid">
            <h3 className="flex items-baseline justify-between border-b-2 border-ink pb-1.5 text-xl font-bold">
              {formatWeekday(date)}
              <span className="text-base font-normal text-ink-soft">{formatShortDate(date)}</span>
            </h3>
            <ol>
              {list.map((s, i) => {
                const leg = i > 0 ? s.transportFromPrevious : null;
                const conflict = conflicts.find(
                  (c) => !c.resolved && c.severity !== "info" && i > 0 && c.affectedStopIds.includes(s.id) && c.affectedStopIds.includes(list[i - 1].id),
                );
                return (
                  <li key={s.id} className="grid grid-cols-[76px_minmax(0,1fr)_auto] gap-x-4 border-b border-rule py-3">
                    <span className="text-[15px] font-bold tabular-nums">{formatTime(s.startTime)}</span>
                    <span>
                      <a href={mapLink(s, i > 0 ? list[i - 1] : undefined)} target="_blank" rel="noreferrer" title={i > 0 ? `Directions from ${list[i - 1].name}` : "Open in Google Maps"} className="block w-fit text-base font-bold leading-snug decoration-rule underline-offset-4 hover:underline">
                        {s.name}
                      </a>
                      <span className="block text-sm text-ink-soft">
                        {leg && `${formatDuration(leg.durationMinutes)} ${MODE_LABEL[leg.mode]} from ${list[i - 1].name}. `}
                        Until {formatTime(s.endTime)}.
                      </span>
                      {conflict && (
                        <span className="mt-1 block text-sm font-bold text-[#B3263A]">
                          {(conflict.availableGapMinutes ?? 0) < 0
                            ? `Starts before ${list[i - 1].name} ends.`
                            : `You'd only have ${formatDuration(conflict.availableGapMinutes)} to get here.`}
                        </span>
                      )}
                    </span>
                    <span className="text-[15px] tabular-nums">{formatCurrency(s.estimatedCostPerPerson)}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {planned.length > 0 && analysis && (
        <footer className="mt-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <div className="max-w-sm">
            {reasons.length > 0 && (
              <p className="text-[15px]">
                Built around what you asked for: {reasons.map((r) => r.charAt(0).toLowerCase() + r.slice(1)).join(", ")}.
              </p>
            )}
            <p className="mt-1 text-sm text-ink-soft">Costs and travel times are estimates.</p>
          </div>
          <p className="text-right">
            <span className="block text-3xl font-extrabold tabular-nums">
              {formatCurrency(Math.round(analysis.budget.estimatedPerPerson))}
            </span>
            <span className="text-sm text-ink-soft">
              each, {formatCurrency(Math.round(analysis.budget.estimatedTotal))} for the group
            </span>
          </p>
        </footer>
      )}
    </article>
  );
}
