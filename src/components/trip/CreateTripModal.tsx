import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { DestinationField, type Destination } from "./DestinationField";
import { TripOnboardingModal } from "./TripOnboardingModal";
import { createTrip } from "../../lib/actions";
import { lookUpTimeZone } from "../../lib/geocode";
import { toDateInput } from "../../lib/format";

const BLANK: Destination = { name: "", lat: null, lng: null };
const inDays = (n: number) => toDateInput(new Date(Date.now() + n * 86400000));

export function CreateTripModal({ open, onClose, uid }: { open: boolean; onClose: () => void; uid: string }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [destination, setDestination] = useState<Destination>(BLANK);
  const [startDate, setStartDate] = useState(() => inDays(14));
  const [endDate, setEndDate] = useState(() => inDays(16));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (destination.lat === null || destination.lng === null) {
      setError("Pick your destination from the list so Tether knows where it is.");
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const timeZone = destination.timeZone ?? (await lookUpTimeZone(destination.lat, destination.lng));
      setCreatedId(
        await createTrip({
          name: name.trim() || destination.name.split(",")[0],
          destination: destination.name,
          destinationLat: destination.lat,
          destinationLng: destination.lng,
          timeZone,
          startDate: new Date(`${startDate}T12:00:00`),
          endDate: new Date(`${endDate}T12:00:00`),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the trip. Try again.");
    } finally {
      setCreating(false);
    }
  }

  if (createdId) {
    return <TripOnboardingModal open={open} tripId={createdId} uid={uid} onDone={() => navigate(`/trip/${createdId}`)} />;
  }

  return (
    <Modal open={open} onClose={onClose} title="New trip">
      <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        <div className="text-sm text-text-secondary">
          <span className="mb-1 block">Where to?</span>
          <DestinationField value={destination} onChange={setDestination} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm text-text-secondary">
            First day
            <input
              type="date"
              required
              className="field mt-1"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
            />
          </label>
          <label className="text-sm text-text-secondary">
            Last day
            <input type="date" required className="field mt-1" min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>
        <label className="text-sm text-text-secondary">
          Trip name (optional)
          <input className="field mt-1" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sam's 30th" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" disabled={creating}>
          {creating ? "Creating trip" : "Create trip"}
        </Button>
      </form>
    </Modal>
  );
}
