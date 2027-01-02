import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DndContext } from "@dnd-kit/core";
import { mockLlmProvider } from "../../functions/src/services/llm/mockLlmProvider";
import { DayLine } from "../components/plan/DayLine";
import { buttonClass } from "../components/ui/Button";
import { Logo } from "../components/ui/Logo";
import { isFirebaseConfigured } from "../lib/firebase";
import { stopsOnDay } from "../lib/plan";
import { useSandboxState } from "../lib/sandbox/hooks";

export default function LandingPage() {
  const navigate = useNavigate();
  const demo = useSandboxState(true)!;
  const fixed = demo.conflicts.every((c) => c.resolved);

  return (
    <div className="mx-auto max-w-6xl px-5 pb-16 pt-6">
      <header className="flex items-center justify-between">
        <Logo />
        {isFirebaseConfigured() && (
          <Link to="/login" className={buttonClass("ghost", "sm")}>
            Sign in
          </Link>
        )}
      </header>

      <main>
      <div className="mt-12 grid items-start gap-x-16 gap-y-14 lg:mt-16 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div>
          <h1 className="max-w-[13ch] text-5xl font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-6xl">
            Your group chat already planned the trip
          </h1>
          <p className="mt-5 max-w-[46ch] text-lg text-text-secondary">
            Tether reads what your friends want, drafts a weekend that fits everyone, and catches the plans that can't
            physically work.
          </p>
          <Link to="/trip/demo" className={buttonClass("primary", "lg", "mt-7")}>
            Open the live demo
          </Link>
          <p className="mt-2.5 text-sm text-text-muted">No account needed. Sample data for a weekend in New York.</p>

          <TryListening />
        </div>

        {stopsOnDay(demo.stops, 1).length > 0 && <section aria-label="A day from the demo trip">
          <DndContext>
            <DayLine
              trip={demo.trip}
              day={1}
              stops={stopsOnDay(demo.stops, 1)}
              conflicts={demo.conflicts}
              recommendations={[]}
              selectedStopId={null}
              dragging={false}
              onSelect={() => navigate("/trip/demo")}
              onEdit={() => navigate("/trip/demo")}
            />
          </DndContext>
          <p className="ml-[70px] text-[15px] text-text-secondary" aria-live="polite">
            {fixed
              ? "That's the real planner. Everything it checks, it checks again on every change."
              : "Dinner is across the river. This one's live, so go ahead and fix it."}
          </p>
        </section>}
      </div>

      <section className="mt-20 grid gap-x-12 gap-y-8 border-t border-border pt-10 md:grid-cols-3">
        <div>
          <h2 className="text-xl font-bold">It asks less</h2>
          <p className="mt-2 text-base text-text-secondary">
            One recommendation at a time, with the reasons. A vote only comes up when the group really is split.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold">It does the math</h2>
          <p className="mt-2 text-base text-text-secondary">
            Travel time, cost and free time are calculated, never guessed by a language model. The model only reads chat.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold">It stays in its lane</h2>
          <p className="mt-2 text-base text-text-secondary">
            Tether never books or spends anything, and nothing it hears counts until someone confirms it.
          </p>
        </div>
      </section>
      </main>
    </div>
  );
}

/** Runs the actual rule-based extractor on whatever the visitor types. Nothing leaves the page. */
function TryListening() {
  const [text, setText] = useState("Vegetarian only, no early mornings, and I'd love a museum. Under $90 a day?");
  const [heard, setHeard] = useState<string[]>([]);

  useEffect(() => {
    let current = true;
    void mockLlmProvider.extractPreferences({ message: text, existingPreferences: [], tripDays: 2 }).then((r) => {
      if (current) setHeard(r.intents.map((i) => i.label));
    });
    return () => {
      current = false;
    };
  }, [text]);

  return (
    <div className="mt-12 max-w-lg">
      <label htmlFor="try" className="text-[15px] font-bold">
        Text it like you'd text your friends
      </label>
      <textarea id="try" rows={2} maxLength={300} className="field mt-2 resize-none" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mt-2 flex min-h-8 flex-wrap items-center gap-1.5 text-sm" aria-live="polite">
        {heard.length === 0 ? (
          <span className="text-text-muted">Mention food, a museum, a budget, a ferry, or something you can't do.</span>
        ) : (
          <>
            <span className="mr-1 text-text-secondary">Tether heard</span>
            {heard.map((label) => (
              <span key={label} className="arrive rounded-full border border-dashed border-primary/70 px-2.5 py-1 text-text-primary">
                {label}
              </span>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
