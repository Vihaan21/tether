import { useEffect, useState } from "react";
import { onSnapshot, query, where } from "firebase/firestore";
import { tripsCol } from "../lib/firestore";
import type { Trip } from "../types/trip";

export function useMyTrips(uid: string | undefined): {
  trips: Trip[];
  loading: boolean;
  error: Error | null;
} {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!uid) {
      setTrips([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(tripsCol(), where("members", "array-contains", uid));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setTrips(snap.docs.map((d) => d.data()));
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err as Error);
        setLoading(false);
      },
    );
    return () => unsubscribe();
  }, [uid]);

  return { trips, loading, error };
}
