import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Sparkles } from "lucide-react";
import { useAuth } from "../../lib/auth";
import { useMyTrips } from "../../hooks/useMyTrips";
import { CreateTripModal } from "../trip/CreateTripModal";
import type { Trip } from "../../types/trip";

const PALETTE = ["#4DA3FF", "#49D18A", "#F6C85F", "#FF9F6B", "#B58AFF", "#6BD3D9"];

function colorForTrip(trip: Trip): string {
  let hash = 0;
  for (let i = 0; i < trip.id.length; i++) hash = trip.id.charCodeAt(i) + ((hash << 5) - hash);
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

/**
 * Always-visible app rail — shows every trip the signed-in user belongs to
 * (via useMyTrips' onSnapshot listener, so a newly created trip appears
 * immediately) and lets them jump between trips or start a new one without
 * leaving the trip room. Mounted on both HomePage and TripPage.
 */
export function TripRail({ activeTripId }: { activeTripId?: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { trips, loading } = useMyTrips(user?.uid);
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <>
      <nav
        aria-label="Your trips"
        className="flex w-16 shrink-0 flex-col items-center gap-3 overflow-y-auto rounded-card border border-border bg-surface py-4"
      >
        <button
          type="button"
          aria-label="Tether home"
          title="Home"
          onClick={() => navigate("/")}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary hover:brightness-110"
        >
          <Sparkles size={18} />
        </button>

        <div className="h-px w-8 bg-border" />

        <div className="flex flex-col items-center gap-2">
          {loading
            ? null
            : trips.map((trip) => {
                const isActive = trip.id === activeTripId;
                const initial = trip.name.trim().charAt(0).toUpperCase() || "?";
                return (
                  <button
                    key={trip.id}
                    type="button"
                    title={trip.name}
                    aria-label={`Open ${trip.name}`}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => navigate(`/trip/${trip.id}`)}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-semibold text-white transition-transform hover:scale-105 ${
                      isActive ? "ring-2 ring-primary ring-offset-2 ring-offset-surface" : ""
                    }`}
                    style={{ backgroundColor: colorForTrip(trip) }}
                  >
                    {initial}
                  </button>
                );
              })}
        </div>

        <button
          type="button"
          aria-label="Create a new trip"
          title="New trip"
          onClick={() => setCreateOpen(true)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-dashed border-border text-text-muted hover:border-primary/50 hover:text-primary"
        >
          <Plus size={18} />
        </button>
      </nav>

      <CreateTripModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  );
}
