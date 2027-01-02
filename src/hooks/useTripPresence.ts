import { useEffect, useState } from "react";
import { isSandboxTrip } from "../lib/sandbox/store";
import { useSandboxState } from "../lib/sandbox/hooks";
import { onSnapshot, type Timestamp } from "firebase/firestore";
import { presenceCol } from "../lib/firestore";

/**
 * Live presence listener — docs/SPEC.md Section 27.4 (Phase 5 stretch #7,
 * "visual polish, not a prerequisite for multiplayer functionality").
 *
 * Firestore has no native "onDisconnect" outside the Realtime Database
 * (explicitly not used in this project — CLAUDE.md/SPEC.md Section 6 call
 * for Firestore-only realtime), so presence here is a heartbeat/TTL model
 * instead: usePresence.ts refreshes the current user's own doc every 20s,
 * and this hook treats any presence doc whose lastSeenAt is older than
 * ONLINE_WINDOW_MS as "away" rather than trusting a guaranteed delete on
 * disconnect (a closed tab/lost connection never reliably fires cleanup).
 */
const ONLINE_WINDOW_MS = 40_000; // 2x the usePresence.ts heartbeat interval

export type PresenceEntry = { uid: string; name: string; lastSeenAtMs: number };

export function useTripPresence(tripId: string | undefined): {
  entries: PresenceEntry[];
  onlineUids: Set<string>;
} {
  const [entries, setEntries] = useState<PresenceEntry[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 10_000);
    return () => clearInterval(interval);
  }, []);

  const sandbox = useSandboxState(isSandboxTrip(tripId));

  useEffect(() => {
    if (!tripId || isSandboxTrip(tripId)) return;

    const unsubscribe = onSnapshot(presenceCol(tripId), (snapshot) => {
      const next: PresenceEntry[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const lastSeenAt = data.lastSeenAt as Timestamp | undefined;
        return {
          uid: docSnap.id,
          name: typeof data.name === "string" ? data.name : docSnap.id,
          lastSeenAtMs: lastSeenAt?.toMillis() ?? 0,
        };
      });
      setEntries(next);
    });

    return () => unsubscribe();
  }, [tripId]);

  if (sandbox) {
    const seen = Object.entries(sandbox.presence).map(([uid, lastSeenAtMs]) => ({ uid, name: uid, lastSeenAtMs }));
    return {
      entries: seen,
      onlineUids: new Set(seen.filter((e) => nowMs - e.lastSeenAtMs < ONLINE_WINDOW_MS).map((e) => e.uid)),
    };
  }

  const onlineUids = new Set(
    entries.filter((e) => nowMs - e.lastSeenAtMs < ONLINE_WINDOW_MS).map((e) => e.uid),
  );

  return { entries, onlineUids };
}
