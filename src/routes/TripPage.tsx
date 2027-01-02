import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ChatPanel } from "../components/chat/ChatPanel";
import { DecisionsPanel } from "../components/decisions/DecisionsPanel";
import { ItinerarySheet } from "../components/itinerary/ItinerarySheet";
import { TripMap } from "../components/map/TripMap";
import { PlanBoard } from "../components/plan/PlanBoard";
import { DemoBar } from "../components/trip/DemoBar";
import { TripOnboardingModal } from "../components/trip/TripOnboardingModal";
import { Budget, TripTopBar } from "../components/trip/TripTopBar";
import { Button, buttonClass } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { SkeletonList } from "../components/ui/Skeleton";
import { useMemberProfiles } from "../hooks/useMemberProfiles";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { usePresence } from "../hooks/usePresence";
import { useTrip } from "../hooks/useTrip";
import { useTripAnalysis } from "../hooks/useTripAnalysis";
import { useTripConflicts } from "../hooks/useTripConflicts";
import { useTripMessages } from "../hooks/useTripMessages";
import { useTripPolls } from "../hooks/useTripPolls";
import { useTripPreferences } from "../hooks/useTripPreferences";
import { useTripPresence } from "../hooks/useTripPresence";
import { useTripRecommendations } from "../hooks/useTripRecommendations";
import { useTripStops } from "../hooks/useTripStops";
import { useTripSuggestions } from "../hooks/useTripSuggestions";
import { ensureTripSuggestions, joinTrip } from "../lib/actions";
import { livePolls } from "../lib/plan";
import { currentPreferences } from "../../functions/src/services/analysis/placeFit";
import { useAuth } from "../lib/auth";
import { useSandboxUid } from "../lib/sandbox/hooks";
import { isSandboxTrip } from "../lib/sandbox/store";
import { toWallClock } from "../lib/wallClock";
import { DEMO_MEMBER_NAMES } from "../data/mockTripData";

/** The demo trip needs no account; every other trip does. */
export default function TripPage() {
  const { tripId = "" } = useParams();
  const { user, loading, signOut } = useAuth();
  const demoUid = useSandboxUid();

  if (isSandboxTrip(tripId)) {
    return <TripRoom key={tripId} tripId={tripId} uid={demoUid} name={DEMO_MEMBER_NAMES[demoUid]} />;
  }
  if (loading) return <Loading />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`/trip/${tripId}`)}`} replace />;
  return <TripRoom key={tripId} tripId={tripId} uid={user.uid} name={user.name} onSignOut={() => void signOut()} />;
}

const scrollToStop = (id: string) =>
  document.getElementById(`stop-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });

type View = "chat" | "plan" | "decisions" | "itinerary";
const VIEWS: Array<[View, string]> = [
  ["chat", "Chat"],
  ["plan", "Plan"],
  ["decisions", "Decisions"],
  ["itinerary", "Itinerary"],
];

function TripRoom({ tripId, uid, name, onSignOut }: { tripId: string; uid: string; name: string; onSignOut?: () => void }) {
  const [view, setView] = useState<View>("plan");
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [editingWishes, setEditingWishes] = useState(false);
  const isOnline = useOnlineStatus();
  const { trip: storedTrip, loading, error } = useTrip(tripId);
  // Rules only let members read these, so wait until the trip itself has loaded.
  const openId = storedTrip ? tripId : undefined;
  const { data: messages, loading: messagesLoading } = useTripMessages(openId);
  const { data: everyPreference } = useTripPreferences(openId);
  const preferences = useMemo(() => currentPreferences(everyPreference), [everyPreference]);
  const { data: storedPolls } = useTripPolls(openId);
  const { data: storedStops, loading: stopsLoading } = useTripStops(openId);
  const { data: conflicts } = useTripConflicts(openId);
  const { data: recommendations } = useTripRecommendations(openId);
  const { data: storedSuggestions } = useTripSuggestions(openId);
  const { analysis } = useTripAnalysis(openId);
  const { onlineUids } = useTripPresence(openId);
  const trip = useMemo(
    () =>
      storedTrip && {
        ...storedTrip,
        startDate: toWallClock(storedTrip.startDate, storedTrip.timeZone),
        endDate: toWallClock(storedTrip.endDate, storedTrip.timeZone),
      },
    [storedTrip],
  );
  const timeZone = storedTrip?.timeZone;
  const everyStop = useMemo(
    () =>
      storedStops.map((s) => ({
        ...s,
        startTime: toWallClock(s.startTime, timeZone),
        endTime: toWallClock(s.endTime, timeZone),
      })),
    [storedStops, timeZone],
  );
  const stops = useMemo(() => everyStop.filter((s) => s.status !== "rejected"), [everyStop]);
  const polls = useMemo(() => livePolls(storedPolls, stops), [storedPolls, stops]);
  // Places already in the plan, or taken out of it, have their own controls.
  const suggestions = useMemo(() => storedSuggestions.filter((p) => !everyStop.some((s) => s.placeId === p.placeId)), [storedSuggestions, everyStop]);
  const removedStops = useMemo(() => everyStop.filter((s) => s.status === "rejected"), [everyStop]);
  const profiles = useMemberProfiles(trip?.members ?? []);
  const isMember = trip !== null;

  usePresence(isMember ? tripId : undefined, uid, name);
  useEffect(() => {
    if (isMember) void ensureTripSuggestions(tripId);
  }, [tripId, isMember]);

  useEffect(() => {
    if (selectedStopId) scrollToStop(selectedStopId);
  }, [selectedStopId, view]);

  if (error) return <CannotOpen tripId={tripId} error={error} isOnline={isOnline} />;
  if (loading) return <Loading />;
  if (!trip) return <CannotOpen tripId={tripId} error={null} isOnline={isOnline} />;

  const names = { ...profiles, [uid]: name };
  const waiting =
    polls.filter((p) => p.status === "open").length +
    conflicts.filter((c) => !c.resolved).length +
    (recommendations.some((r) => r.status === "active") ? 1 : 0) +
    (analysis?.budget.status === "over" ? 1 : 0);

  function showStop(id: string) {
    setView("plan");
    setSelectedStopId(id);
    // Also covers asking for the same stop twice, which changes no state.
    requestAnimationFrame(() => scrollToStop(id));
  }

  return (
    <div className="flex h-full flex-col">
      <TripTopBar trip={trip} names={names} onlineUids={onlineUids} analysis={analysis} isOnline={isOnline} onEditWishes={() => setEditingWishes(true)} onSignOut={onSignOut} />
      {editingWishes && (
        <TripOnboardingModal open tripId={tripId} uid={uid} confirmed={everyPreference} currentPace={trip.settings.pace} onDone={() => setEditingWishes(false)} />
      )}
      {isSandboxTrip(tripId) && (
        <DemoBar
          uid={uid}
          messages={messages}
          polls={polls}
          conflicts={conflicts}
          recommendations={recommendations}
          stops={stops}
          onShowStop={showStop}
          onView={(next) => {
            setView(next);
            if (next === "chat") requestAnimationFrame(() => document.getElementById("composer")?.focus());
          }}
        />
      )}

      <main className="grid min-h-0 flex-1 room:grid-cols-[340px_minmax(0,1fr)_340px]">
        <div className={`no-print min-h-0 border-border room:block room:border-r ${view === "chat" ? "" : "hidden"}`}>
          <ChatPanel
            trip={trip}
            messages={messages}
            preferences={everyPreference}
            loading={messagesLoading}
            active={view === "chat"}
            uid={uid}
            userName={name}
            onShowStop={showStop}
          />
        </div>

        <section
          aria-label={view === "itinerary" ? "Final itinerary" : "Plan"}
          className={`print-sheet min-h-0 min-w-0 flex-col overflow-y-auto room:flex ${
            view === "plan" || view === "itinerary" ? "flex" : "hidden"
          }`}
        >
          <div className="no-print sticky top-0 z-10 hidden h-12 shrink-0 items-center gap-1 border-b border-border bg-bg px-4 room:flex">
            {(["plan", "itinerary"] as const).map((v) => {
              const current = v === "itinerary" ? view === "itinerary" : view !== "itinerary";
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={current}
                  onClick={() => setView(v)}
                  className={`h-8 rounded-lg px-3 text-[15px] font-bold ${
                    current ? "bg-surface-hover text-text-primary" : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  {v === "plan" ? "Plan" : "Final itinerary"}
                </button>
              );
            })}
          </div>
          {view === "itinerary" ? (
            <div className="p-3 sm:p-6">
              <ItinerarySheet
                trip={trip}
                stops={stops}
                polls={polls}
                conflicts={conflicts}
                analysis={analysis}
                memberNames={trip.members.map((m) => names[m] ?? "Traveler")}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-4 p-4 room:p-5">
              {stops.length > 0 && <Budget className="block w-full md:hidden" analysis={analysis} onEdit={() => setEditingWishes(true)} />}
              <TripMap stops={stops} conflicts={conflicts} selectedStopId={selectedStopId} onSelect={setSelectedStopId} />
              <PlanBoard
                trip={trip}
                stops={stops}
                removedStops={removedStops}
                conflicts={conflicts}
                recommendations={recommendations}
                suggestions={suggestions}
                preferences={preferences}
                loading={stopsLoading}
                uid={uid}
                selectedStopId={selectedStopId}
                onSelect={setSelectedStopId}
                onShow={showStop}
              />
            </div>
          )}
        </section>

        <div className={`no-print min-h-0 border-border room:block room:border-l ${view === "decisions" ? "" : "hidden"}`}>
          <DecisionsPanel
            tripId={tripId}
            uid={uid}
            memberIds={trip.members}
            names={names}
            polls={polls}
            recommendations={recommendations}
            conflicts={conflicts}
            stops={stops}
            preferences={preferences}
            onShowStop={showStop}
            onEditWishes={() => setEditingWishes(true)}
            analysis={analysis}
          />
        </div>
      </main>

      <nav aria-label="Trip sections" className="no-print grid shrink-0 grid-cols-4 border-t border-border bg-surface room:hidden">
        {VIEWS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
            className={`h-14 border-t-2 text-sm font-bold ${
              view === id ? "border-primary text-text-primary" : "border-transparent text-text-muted"
            }`}
          >
            {label}
            {id === "decisions" && waiting > 0 && <span className="ml-1 text-primary">{waiting}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Loading() {
  return (
    <div className="mx-auto max-w-3xl p-6" role="status" aria-label="Loading trip">
      <SkeletonList rows={6} />
    </div>
  );
}

function CannotOpen({ tripId, error, isOnline }: { tripId: string; error: Error | null; isOnline: boolean }) {
  const navigate = useNavigate();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const notMember = (error as { code?: string } | null)?.code === "permission-denied";

  async function join() {
    setJoining(true);
    setJoinError(null);
    try {
      await joinTrip(tripId);
      navigate(0);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Couldn't join that trip.");
      setJoining(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center">
      <EmptyState
        title={!isOnline ? "You're offline" : notMember ? "You're invited" : "This trip won't open"}
        description={
          joinError ??
          (!isOnline
            ? "Reconnect and this trip will load."
            : notMember
              ? "Join this trip to see the chat and the plan."
              : "The link may be wrong, or Tether can't reach its server right now.")
        }
        action={
          <div className="flex gap-2">
            {isOnline && notMember ? (
              <Button disabled={joining} onClick={() => void join()}>
                {joining ? "Joining" : "Join trip"}
              </Button>
            ) : (
              <Button onClick={() => navigate(0)}>Try again</Button>
            )}
            <Link to="/" className={buttonClass("ghost")}>
              Your trips
            </Link>
          </div>
        }
      />
    </div>
  );
}
