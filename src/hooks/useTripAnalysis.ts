import { useEffect, useState } from "react";
import { isSandboxTrip } from "../lib/sandbox/store";
import { useSandboxState } from "../lib/sandbox/hooks";
import { onSnapshot } from "firebase/firestore";
import { analysisDoc } from "../lib/firestore";
import type { TripAnalysis } from "../types/trip";

export function useTripAnalysis(tripId: string | undefined) {
  const [analysis, setAnalysis] = useState<TripAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const sandbox = useSandboxState(isSandboxTrip(tripId));

  useEffect(() => {
    if (!tripId || isSandboxTrip(tripId)) return;

    setLoading(true);
    const unsubscribe = onSnapshot(
      analysisDoc(tripId),
      (snapshot) => {
        setAnalysis(snapshot.exists() ? snapshot.data() : null);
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

  if (sandbox) return { analysis: sandbox.analysis, loading: false, error: null };
  return { analysis, loading, error };
}
