import { announce } from "../../lib/notify";
import { Check, ExternalLink, RotateCcw } from "lucide-react";
import { DEMO_MEMBER_NAMES } from "../../data/mockTripData";
import { clearPlan } from "../../lib/sandbox/engine";
import { resetSandbox, setSandboxUid } from "../../lib/sandbox/store";
import type { TripConflict, TripMessage, TripPoll, TripRecommendation, TripStop } from "../../types/trip";

/** Says plainly what is simulated, and gives a visitor five things to try. */
export function DemoBar({
  uid,
  messages,
  polls,
  conflicts,
  recommendations,
  stops,
  onShowStop,
  onView,
}: {
  uid: string;
  messages: TripMessage[];
  polls: TripPoll[];
  conflicts: TripConflict[];
  recommendations: TripRecommendation[];
  stops: TripStop[];
  onShowStop: (stopId: string) => void;
  onView: (view: "chat" | "plan" | "decisions") => void;
}) {
  const broken = conflicts.find((c) => !c.resolved);
  const gap = recommendations.find((r) => r.status === "active");
  const others = Object.entries(DEMO_MEMBER_NAMES).filter(([id]) => id !== uid);
  // A step only shows while there's something to do it on: a fresh plan has no broken connection.
  const steps: Array<[string, boolean, () => void, boolean?]> = [
    ["Fix the connection", !broken, () => onShowStop(broken?.affectedStopIds[1] ?? "stop-dinner-dumbo"), conflicts.length > 0],
    ["Vote on the ride", polls.some((p) => p.status !== "open"), () => onView("decisions"), polls.length > 0],
    ["Fill the gap", recommendations.some((r) => r.status === "accepted"), () => (gap ? onShowStop(gap.relatedStopIds[1]) : onView("decisions")), recommendations.length > 0],
    ["Say what you want", messages.some((m) => m.source === "user" && m.id.startsWith("msg-m")), () => onView("chat")],
    [
      "Draft a new plan",
      stops.some((s) => s.draftId),
      () => {
        if (stops.length > 0) announce("Plan cleared. Now let Tether draft one", { label: "Undo", run: clearPlan() });
        onView("plan");
        requestAnimationFrame(() => document.getElementById("draft")?.scrollIntoView({ block: "center" }));
      },
    ],
  ];

  return (
    <section aria-label="Demo controls" className="no-print flex shrink-0 flex-col justify-between gap-x-6 gap-y-2 border-b border-border bg-surface px-4 py-2 text-sm xl:flex-row xl:items-center">
      <ol className="relative flex gap-x-4 overflow-x-auto" aria-label="Things to try">
        {steps.filter(([, , , shown]) => shown !== false).map(([label, done, go]) => (
          <li key={label} className="shrink-0">
            <button
              type="button"
              onClick={go}
              className={`flex h-7 items-center gap-1.5 rounded-md hover:text-primary ${done ? "text-text-muted" : "text-text-primary"}`}
            >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                done ? "border-success bg-success text-on-primary" : "border-text-muted"
              }`}
            >
              {done && <Check size={11} strokeWidth={3.5} aria-hidden="true" />}
            </span>
            {label}
            {done && <span className="sr-only">(done)</span>}
            </button>
          </li>
        ))}
      </ol>
      <div className="flex items-center justify-between gap-x-4 text-text-secondary">
        <label className="flex items-center gap-1.5">
          Demo data mode. You're
          <select
            value={uid}
            onChange={(e) => setSandboxUid(e.target.value)}
            className="rounded-md border border-border bg-bg px-1.5 py-0.5 font-semibold text-text-primary"
          >
            {Object.entries(DEMO_MEMBER_NAMES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <span className="hidden md:inline">Your friends are scripted.</span>
        </label>
        <a
          href={`/trip/demo?as=${others[0][0].replace("demo-", "")}`}
          target="_blank"
          rel="noopener"
          className="hidden items-center gap-1 font-semibold text-primary hover:text-primary-hover md:inline-flex"
        >
          Join as {others[0][1]} <ExternalLink size={13} aria-hidden="true" />
        </a>
        <button type="button" onClick={() => announce("Demo started over", { label: "Undo", run: resetSandbox() })} className="inline-flex items-center gap-1 font-semibold hover:text-text-primary">
          <RotateCcw size={13} aria-hidden="true" /> Start over
        </button>
      </div>
    </section>
  );
}
