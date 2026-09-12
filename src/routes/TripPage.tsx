import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { LogOut } from "lucide-react";

import { useAuth } from "../lib/auth";
import { useTrip } from "../hooks/useTrip";
import { useTripMessages } from "../hooks/useTripMessages";
import { useTripPreferences } from "../hooks/useTripPreferences";
import { useTripPolls } from "../hooks/useTripPolls";
import { useTripStops } from "../hooks/useTripStops";
import { useTripConflicts } from "../hooks/useTripConflicts";
import { useTripRecommendations } from "../hooks/useTripRecommendations";
import { useTripSuggestions } from "../hooks/useTripSuggestions";
import { useTripAnalysis } from "../hooks/useTripAnalysis";
import { joinTrip, sendChatMessage, ensureTripSuggestions } from "../lib/actions";
import { isDemoMode } from "../lib/demoMode";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { usePresence } from "../hooks/usePresence";
import { useTripPresence } from "../hooks/useTripPresence";

import { TripRail } from "../components/layout/TripRail";
import { TripHeader } from "../components/layout/TripHeader";
import { MemberAvatars } from "../components/layout/MemberAvatars";
import { ConstraintChipList } from "../components/layout/ConstraintChipList";
import { DecisionInboxBadge } from "../components/layout/DecisionInboxBadge";
import { DemoModeBadge } from "../components/layout/DemoModeBadge";
import { ConnectionStatusBadge } from "../components/layout/ConnectionStatusBadge";
import { TetherSidePanel } from "../components/layout/TetherSidePanel";
import { BudgetMeter } from "../components/budget/BudgetMeter";
import { FairnessMeter } from "../components/layout/FairnessMeter";
import { Tabs } from "../components/ui/Tabs";
import { SkeletonList } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";

import { PrivacyModeNotice } from "../components/chat/PrivacyModeNotice";
import { ChatFeed } from "../components/chat/ChatFeed";
import { ChatComposer } from "../components/chat/ChatComposer";
import { PreferenceExtractionPreview } from "../components/chat/PreferenceExtractionPreview";

import { TripTimeline } from "../components/timeline/TripTimeline";
import { MapPanel } from "../components/map/MapPanel";
import { FinalItineraryView } from "../components/itinerary/FinalItineraryView";

type TabId = "chat" | "plan" | "final";

export default function TripPage() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>("chat");
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  const { trip, loading: tripLoading, error: tripError } = useTrip(tripId);
  const { data: messages, loading: messagesLoading } = useTripMessages(tripId);
  const { data: preferences, loading: preferencesLoading } = useTripPreferences(tripId);
  const { data: polls } = useTripPolls(tripId);
  const { data: stops, loading: stopsLoading } = useTripStops(tripId);
  const { data: conflicts } = useTripConflicts(tripId);
  const { data: recommendations } = useTripRecommendations(tripId);
  const { data: suggestions, loading: suggestionsLoading } = useTripSuggestions(tripId);
  const { analysis } = useTripAnalysis(tripId);
  // Kicks off geocoding + the initial nearby-places search the first time
  // this trip room is opened (see ensureTripSuggestions's own comment) —
  // safe to fire on every mount since the Cloud Function is idempotent.
  useEffect(() => {
    if (!tripId) return;
    void ensureTripSuggestions(tripId);
  }, [tripId]);
  // Presence (SPEC.md Section 27.4, Phase 5 stretch #7) — uses user?.uid
  // directly rather than the `currentUid` fallback computed below, since
  // both hooks must be called unconditionally before any early return and
  // `trip` (needed for that fallback) may not have loaded yet. Both hooks
  // safely no-op until a real uid is available.
  usePresence(tripId, user?.uid, user?.name ?? "Traveler");
  const { onlineUids } = useTripPresence(tripId);

  if (!authLoading && !user) {
    return <Navigate to="/login" replace />;
  }

  if (tripError) {
    const permissionDenied =
      "code" in tripError && (tripError as { code?: string }).code === "permission-denied";
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          title="Tether couldn't load this trip"
          description={
            !isOnline
              ? "You appear to be offline. Reconnect to the internet and try again."
              : permissionDenied
                ? "You're signed in, but not on this trip yet. Join it to open the shared room."
                : "There was a problem reaching Firestore. Check that the trip exists and that you're a member, then try again."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {permissionDenied && tripId && (
                <button
                  type="button"
                  onClick={() => {
                    void joinTrip(tripId)
                      .then(() => window.location.reload())
                      .catch(() => navigate("/"));
                  }}
                  className="rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-on-primary hover:bg-primary-hover"
                >
                  Join this trip
                </button>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full border border-border px-4 py-1.5 text-sm font-medium text-text-secondary hover:bg-surface-hover"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => {
                  void signOut().then(() => navigate("/"));
                }}
                className="rounded-full border border-border px-4 py-1.5 text-sm font-medium text-text-secondary hover:bg-surface-hover"
              >
                Sign out
              </button>
            </div>
          }
        />
      </div>
    );
  }

  // Gate on authLoading too, not just tripLoading: without this, if the
  // trip document resolves before Firebase Auth's onAuthStateChanged fires,
  // `user` would still be null here and currentUid below would silently
  // fall back to an arbitrary member id for one or more renders.
  if (authLoading || tripLoading || !trip) {
    return (
      <div className="p-6">
        <SkeletonList rows={5} />
      </div>
    );
  }

  if (!tripId) return null;

  const currentUid = user?.uid ?? trip.members[0];
  const openPollCount = polls.filter((p) => p.status === "open").length;
  const activeRecommendationCount = recommendations.filter((r) => r.status === "active").length;
  const unresolvedConflictCount = conflicts.filter((c) => !c.resolved).length;
  const decisionInboxCount = openPollCount + activeRecommendationCount + unresolvedConflictCount;
  const pendingExtractionCount = messages.filter((m) => m.extractedIntentStatus === "pending").length;

  return (
    <div className="grid h-full grid-cols-[64px_260px_minmax(0,1fr)_320px] gap-3 p-3">
      <TripRail activeTripId={tripId} />

      {/* Left sidebar */}
      <aside className="flex flex-col gap-5 overflow-y-auto rounded-card border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {isDemoMode() && <DemoModeBadge />}
            {!isOnline && <ConnectionStatusBadge />}
          </div>
          <button
            aria-label="Sign out"
            title="Sign out"
            onClick={() => {
              void signOut().then(() => navigate("/"));
            }}
            className="ml-auto text-text-muted hover:text-text-secondary"
          >
            <LogOut size={16} />
          </button>
        </div>
        <TripHeader trip={trip} />
        <MemberAvatars memberIds={trip.members} currentUid={currentUid} onlineUids={onlineUids} />
        <BudgetMeter budget={analysis?.budget ?? null} />
        <FairnessMeter fairness={analysis?.fairness ?? null} />
        <ConstraintChipList preferences={preferences} />
        <DecisionInboxBadge count={decisionInboxCount} />
      </aside>

      {/* Main workspace */}
      <main className="flex min-w-0 flex-col gap-3">
        <Tabs<TabId>
          tabs={[
            { id: "chat", label: "Chat" },
            { id: "plan", label: "Plan", badge: unresolvedConflictCount },
            { id: "final", label: "Final itinerary" },
          ]}
          active={activeTab}
          onChange={setActiveTab}
        />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-border bg-surface">
          {activeTab === "chat" && (
            <div className="flex h-full flex-col">
              <PrivacyModeNotice tripId={tripId} privacyMode={trip.settings.privacyMode} />
              <ChatFeed messages={messages} loading={messagesLoading} currentUid={currentUid} />
              <PreferenceExtractionPreview pendingCount={pendingExtractionCount} />
              <ChatComposer
                onSend={(text) =>
                  sendChatMessage(tripId, {
                    uid: currentUid,
                    name: user?.name ?? "Traveler",
                    text,
                  })
                }
              />
            </div>
          )}

          {activeTab === "plan" && (
            <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
              <TripTimeline
                tripId={tripId}
                trip={trip}
                stops={stops}
                conflicts={conflicts}
                loading={stopsLoading}
                selectedStopId={selectedStopId}
                onSelectStop={setSelectedStopId}
                suggestions={suggestions}
                suggestionsLoading={suggestionsLoading}
                currentUid={currentUid}
              />
              <MapPanel
                stops={stops}
                conflicts={conflicts}
                selectedStopId={selectedStopId}
                onSelect={setSelectedStopId}
              />
            </div>
          )}

          {activeTab === "final" && (
            <div className="h-full overflow-y-auto p-4">
              <FinalItineraryView
                trip={trip}
                stops={stops}
                polls={polls}
                conflicts={conflicts}
                analysis={analysis}
              />
            </div>
          )}
        </div>
      </main>

      {/* Right Tether panel */}
      <aside className="overflow-hidden rounded-card border border-border bg-surface">
        <TetherSidePanel
          tripId={tripId}
          memberIds={trip.members}
          currentUid={currentUid}
          preferences={preferences}
          preferencesLoading={preferencesLoading}
          recommendations={recommendations}
          polls={polls}
        />
      </aside>
    </div>
  );
}
