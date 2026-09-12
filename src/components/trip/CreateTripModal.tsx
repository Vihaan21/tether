import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { LocationAutocomplete, type LocationValue } from "../location/LocationAutocomplete";
import { TripOnboardingModal } from "./TripOnboardingModal";
import { createTrip } from "../../lib/actions";
import { useAuth } from "../../lib/auth";

const inputClass =
  "w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none";

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function CreateTripModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [location, setLocation] = useState<LocationValue>({ name: "", lat: null, lng: null });
  const [startDate, setStartDate] = useState(toDateInput(new Date()));
  const [endDate, setEndDate] = useState(toDateInput(new Date(Date.now() + 86400000)));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once createTrip succeeds — switches this modal over to the
  // onboarding questionnaire (TripOnboardingModal) for that new trip
  // before finally navigating in, rather than dropping the group straight
  // into an empty room.
  const [onboardingTripId, setOnboardingTripId] = useState<string | null>(null);

  function reset() {
    setName("");
    setLocation({ name: "", lat: null, lng: null });
    setError(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const start = new Date(`${startDate}T12:00:00`);
      const end = new Date(`${endDate}T12:00:00`);
      if (!name.trim() || !location.name.trim() || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new Error("Name, destination, and dates are required.");
      }
      if (end < start) throw new Error("End date must be on or after the start date.");
      const id = await createTrip({
        name,
        destination: location.name,
        destinationLat: location.lat,
        destinationLng: location.lng,
        startDate: start,
        endDate: end,
      });
      reset();
      setOnboardingTripId(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the trip.");
    } finally {
      setCreating(false);
    }
  }

  if (onboardingTripId && user) {
    return (
      <TripOnboardingModal
        open={open}
        tripId={onboardingTripId}
        uid={user.uid}
        onDone={() => {
          const id = onboardingTripId;
          setOnboardingTripId(null);
          onClose();
          navigate(`/trip/${id}`);
        }}
      />
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        onClose();
      }}
      title="New trip"
    >
      <form className="flex flex-col gap-3" onSubmit={(e) => void handleCreate(e)}>
        <label className="text-xs text-text-muted">
          Trip name
          <input
            className={`${inputClass} mt-1`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Summer in Europe"
            aria-label="Trip name"
            autoFocus
          />
        </label>

        <label className="text-xs text-text-muted">
          Destination
          <div className="mt-1">
            <LocationAutocomplete value={location} onChange={setLocation} />
          </div>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-text-muted">
            Start
            <input
              type="date"
              className={`${inputClass} mt-1`}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label className="text-xs text-text-muted">
            End
            <input
              type="date"
              className={`${inputClass} mt-1`}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
        </div>

        <Button type="submit" disabled={creating} className="mt-1">
          <Plus size={14} />
          {creating ? "Creating…" : "Create trip"}
        </Button>
        {error && <p className="text-xs text-danger">{error}</p>}
      </form>
    </Modal>
  );
}
