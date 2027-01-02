import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Plus } from "lucide-react";
import { CreateTripModal } from "../components/trip/CreateTripModal";
import { Button } from "../components/ui/Button";
import { Logo } from "../components/ui/Logo";
import { SkeletonList } from "../components/ui/Skeleton";
import { useMyTrips } from "../hooks/useMyTrips";
import { joinTrip } from "../lib/actions";
import type { AppUser } from "../lib/auth";
import { useAuth } from "../lib/auth";
import { formatDateRange } from "../lib/format";
import { parseTripCode } from "../lib/tripId";
import { toWallClock } from "../lib/wallClock";

export default function HomePage({ user }: { user: AppUser }) {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { trips, loading, error } = useMyTrips(user.uid);
  const [code, setCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [creating, setCreating] = useState(false);
  const sorted = [...trips].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());

  async function join(e: FormEvent) {
    e.preventDefault();
    const id = parseTripCode(code);
    if (!id) return;
    setJoining(true);
    setJoinError(null);
    try {
      await joinTrip(id);
      navigate(`/trip/${id}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Couldn't join that trip.");
      setJoining(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col px-5 py-6">
      <header className="flex items-center justify-between">
        <Logo />
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          Sign out
        </Button>
      </header>

      <div className="mt-12 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-extrabold tracking-tight">Your trips</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus size={17} aria-hidden="true" /> New trip
        </Button>
      </div>

      <div className="mt-6">
        {loading ? (
          <SkeletonList rows={3} />
        ) : error ? (
          <p role="alert" className="text-[15px] text-danger">
            Your trips didn't load. Refresh to try again.
          </p>
        ) : sorted.length === 0 ? (
          <div className="rounded-card border border-dashed border-border px-6 py-8">
            <p className="text-lg font-bold">No trips yet, {user.name.split(" ")[0]}</p>
            <p className="mt-1 max-w-md text-[15px] text-text-secondary">
              Start one and send the link to your friends, or{" "}
              <Link to="/trip/demo" className="font-semibold text-primary hover:text-primary-hover">
                look around the demo weekend
              </Link>
              .
            </p>
          </div>
        ) : (
          <ul className="border-t border-border">
            {sorted.map((t) => (
              <li key={t.id} className="border-b border-border">
                <Link to={`/trip/${t.id}`} className="group flex items-center justify-between gap-4 px-1 py-4 hover:bg-surface">
                  <span className="min-w-0">
                    <span className="block truncate text-xl font-bold">{t.name}</span>
                    <span className="block truncate text-[15px] text-text-secondary">
                      {formatDateRange(toWallClock(t.startDate, t.timeZone), toWallClock(t.endDate, t.timeZone))}, {t.destination}, {t.members.length}{" "}
                      {t.members.length === 1 ? "traveler" : "travelers"}
                    </span>
                  </span>
                  <ArrowRight size={18} className="shrink-0 text-text-muted transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form onSubmit={(e) => void join(e)} className="mt-10 max-w-md">
        <label htmlFor="trip-code" className="text-[15px] font-bold">
          Got an invite?
        </label>
        <div className="mt-2 flex gap-2">
          <input id="trip-code" className="field" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste the link or code" spellCheck={false} />
          <Button type="submit" variant="secondary" disabled={joining || !code.trim()}>
            {joining ? "Joining" : "Join"}
          </Button>
        </div>
        {joinError && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {joinError}
          </p>
        )}
      </form>

      {creating && <CreateTripModal open uid={user.uid} onClose={() => setCreating(false)} />}
    </div>
  );
}
