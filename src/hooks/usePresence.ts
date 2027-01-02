import { useEffect } from "react";
import { deleteDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { heartbeat, leave } from "../lib/sandbox/engine";
import { isSandboxTrip } from "../lib/sandbox/store";
import { presenceDoc } from "../lib/firestore";

// Comfortably inside useTripPresence.ts's 40s online window even allowing
// for a slow/delayed tick.
const HEARTBEAT_INTERVAL_MS = 20_000;

/**
 * Writes (and periodically refreshes) the current user's own presence
 * heartbeat doc — docs/SPEC.md Section 27.4 (Phase 5 stretch #7). Side
 * -effect only hook, no return value; pair with useTripPresence.ts to read
 * who's currently present.
 *
 * Firestore rules restrict this doc to exactly `{uid, name, lastSeenAt}`
 * and only the matching uid may write it (see firestore.rules'
 * presence/{uid} block) — matches every field this hook ever sends.
 */
export function usePresence(tripId: string | undefined, uid: string | undefined, name: string): void {
  useEffect(() => {
    if (!tripId || !uid) return;

    if (isSandboxTrip(tripId)) {
      const beat = () => heartbeat(uid);
      const exit = () => leave(uid);
      beat();
      const timer = setInterval(beat, HEARTBEAT_INTERVAL_MS);
      window.addEventListener("pagehide", exit);
      return () => {
        clearInterval(timer);
        window.removeEventListener("pagehide", exit);
        exit();
      };
    }

    const ref = presenceDoc(tripId, uid);
    const writeHeartbeat = () => {
      void setDoc(ref, { uid, name, lastSeenAt: serverTimestamp() }).catch(() => undefined);
    };

    writeHeartbeat();
    const interval = setInterval(writeHeartbeat, HEARTBEAT_INTERVAL_MS);

    return () => {
      clearInterval(interval);
      // Best-effort only — a closed tab or lost connection won't run this,
      // which is exactly why useTripPresence.ts's reader-side staleness
      // check exists rather than relying on deletion alone.
      void deleteDoc(ref).catch(() => undefined);
    };
  }, [tripId, uid, name]);
}
