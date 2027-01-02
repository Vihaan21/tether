import { useEffect, useState } from "react";
import { isSandboxTrip } from "../lib/sandbox/store";
import { useSandboxState } from "../lib/sandbox/hooks";
import { onSnapshot } from "firebase/firestore";
import { tripDoc } from "../lib/firestore";
import type { Trip } from "../types/trip";

export type UseTripResult = {
  trip: Trip | null;
  loading: boolean;
  error: Error | null;
};

/**
 * Loads a single trip document with a live snapshot listener against real
 * Firestore (a live project, or the local emulator in dev — see
 * src/lib/firebase.ts). No client-side fixture fallback: if Firestore is
 * unreachable this surfaces as a loading/error state (Section 25), which
 * is the correct behavior — silently rendering local fixture data would
 * break multi-window sync.
 */
export function useTrip(tripId: string | undefined): UseTripResult {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const sandbox = useSandboxState(isSandboxTrip(tripId));

  useEffect(() => {
    if (!tripId || isSandboxTrip(tripId)) return;

    setLoading(true);
    const unsubscribe = onSnapshot(
      tripDoc(tripId),
      (snapshot) => {
        setTrip(snapshot.exists() ? snapshot.data() : null);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err as Error);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [tripId]);

  if (sandbox) return { trip: sandbox.trip, loading: false, error: null };
  return { trip, loading, error };
}
