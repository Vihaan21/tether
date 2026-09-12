import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { analysisDoc } from "../lib/firestore";
import type { TripAnalysis } from "../types/trip";

export function useTripAnalysis(tripId: string | undefined) {
  const [analysis, setAnalysis] = useState<TripAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!tripId) return;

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

  return { analysis, loading, error };
}
