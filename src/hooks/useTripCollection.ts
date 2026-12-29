import { useEffect, useState } from "react";
import type { SandboxState } from "../lib/sandbox/store";
import { isSandboxTrip } from "../lib/sandbox/store";
import { useSandboxState } from "../lib/sandbox/hooks";
import { onSnapshot, query, orderBy, type CollectionReference, type QueryConstraint } from "firebase/firestore";

export type UseTripCollectionResult<T> = {
  data: T[];
  loading: boolean;
  error: Error | null;
};

/**
 * Generic live-collection subscription helper used by the useTrip* hooks.
 *
 * Always subscribes to real Firestore (whether that's a live project or,
 * in local dev, the Firestore emulator — see src/lib/firebase.ts). "Demo
 * mode" mocks server-side AI/Places/Routing/Sunset providers, not
 * Firestore itself, so every trip member's live edits must flow through
 * the same onSnapshot listener for multi-window sync to actually work.
 *
 * Callers must pass a stable *factory function* (e.g. the module-level
 * `messagesCol` export), not an already-constructed CollectionReference.
 * `collection(db, ...)` returns a new object identity on every call, so if
 * a caller built the ref inline on every render (`tripId ? messagesCol(tripId)
 * : null`) and we depended on that object in this effect, the effect would
 * see a "changed" dependency on every render — including the render this
 * same effect's own onSnapshot callback triggers via setData — producing an
 * infinite subscribe/unsubscribe loop (visible as UI flicker and dropped or
 * duplicated snapshot events). Depending on the stable factory function
 * reference instead avoids that entirely.
 */
export function useTripCollection<T>(
  tripId: string | undefined,
  collectionFn: ((tripId: string) => CollectionReference<T>) | null,
  fromSandbox: (state: SandboxState) => T[],
  orderByField?: keyof T & string,
): UseTripCollectionResult<T> {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const sandbox = useSandboxState(isSandboxTrip(tripId));

  useEffect(() => {
    if (!tripId || !collectionFn || isSandboxTrip(tripId)) return;

    setLoading(true);
    const collectionRef = collectionFn(tripId);
    const constraints: QueryConstraint[] = orderByField ? [orderBy(orderByField)] : [];
    const q = constraints.length ? query(collectionRef, ...constraints) : collectionRef;

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setData(snapshot.docs.map((d) => d.data()));
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err as Error);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [tripId, collectionFn, orderByField]);

  if (sandbox) return { data: fromSandbox(sandbox), loading: false, error: null };
  return { data, loading, error };
}
