import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Plus, Sparkles } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useMyTrips } from "../hooks/useMyTrips";
import { joinTrip } from "../lib/actions";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { TripRail } from "../components/layout/TripRail";
import { CreateTripModal } from "../components/trip/CreateTripModal";
import { DemoModeBadge } from "../components/layout/DemoModeBadge";
import { isDemoMode } from "../lib/demoMode";
import { DEMO_TRIP_ID } from "../data/mockTripData";
import { formatTripId, normalizeTripId } from "../lib/tripId";

const inputClass =
  "w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none";

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function HomePage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { trips, loading } = useMyTrips(user?.uid);
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const alreadyInDemo = trips.some((t) => t.id === DEMO_TRIP_ID);

  async function handleJoin(tripId: string) {
    setJoinError(null);
    setJoining(true);
    try {
      const id = normalizeTripId(tripId);
      await joinTrip(id);
      navigate(`/trip/${id}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Could not join that trip.");
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="grid h-full grid-cols-[64px_minmax(0,1fr)] gap-3 p-3">
      <TripRail />
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-6 overflow-y-auto py-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Sparkles size={18} />
            </div>
            <span className="text-lg font-semibold text-text-primary">Tether</span>
            {isDemoMode() && <DemoModeBadge />}
          </div>
          <h1 className="mt-4 text-2xl font-semibold text-text-primary">Hi, {user?.name}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Create a trip or join a friend's room. Two tabs, two accounts, same trip — that's the live
            group canvas.
          </p>
        </div>
        <Button
          variant="ghost"
          onClick={() => {
            void signOut().then(() => navigate("/login"));
          }}
          aria-label="Sign out"
        >
          <LogOut size={16} />
          Sign out
        </Button>
      </header>

      <section>
        <p className="mb-2 text-xs uppercase tracking-wide text-text-muted">Your trips</p>
        {loading ? (
          <p className="text-sm text-text-muted">Loading trips…</p>
        ) : trips.length === 0 ? (
          <p className="text-sm text-text-muted">You're not in a trip yet. Join NYC Weekend or create one.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {trips.map((trip) => (
              <button
                key={trip.id}
                type="button"
                onClick={() => navigate(`/trip/${trip.id}`)}
                className="rounded-card border border-border bg-surface px-4 py-3 text-left hover:border-primary/50"
              >
                <p className="text-sm font-medium text-text-primary">{trip.name}</p>
                <p className="text-xs text-text-muted">
                  {trip.destination} · {trip.members.length} traveler{trip.members.length === 1 ? "" : "s"} ·{" "}
                  {toDateInput(trip.startDate)} – {toDateInput(trip.endDate)}
                </p>
                <p className="mt-1 font-mono text-[11px] text-text-muted">ID {formatTripId(trip.id)}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      <Card>
        <p className="text-xs uppercase tracking-wide text-text-muted">Join a trip</p>
        <p className="mt-1 text-sm text-text-secondary">
          Enter the trip id your friend shared — only that exact code opens their room. Or join the seeded NYC Weekend demo.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            className={inputClass}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="Trip id (e.g. 7KMQ2P9H)"
            aria-label="Trip id"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <Button disabled={joining || !joinCode.trim()} onClick={() => void handleJoin(joinCode)}>
            {joining ? "Joining…" : "Join"}
          </Button>
        </div>
        {!alreadyInDemo && (
          <Button
            className="mt-2"
            variant="secondary"
            disabled={joining}
            onClick={() => void handleJoin(DEMO_TRIP_ID)}
          >
            Join NYC Weekend
          </Button>
        )}
        {joinError && <p className="mt-2 text-xs text-danger">{joinError}</p>}
      </Card>

      <Card>
        <p className="text-xs uppercase tracking-wide text-text-muted">Start something new</p>
        <p className="mt-1 text-sm text-text-secondary">
          Pick a destination and dates — friends can join with the trip id once it's created.
        </p>
        <Button className="mt-3" onClick={() => setCreateOpen(true)}>
          <Plus size={14} />
          Create trip
        </Button>
      </Card>
      </div>

      <CreateTripModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
