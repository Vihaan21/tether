import { useEffect, useState } from "react";

/**
 * Tracks browser network connectivity (SPEC.md Section 25: "If Firestore is
 * offline... show an offline status badge. Preserve local user feedback but
 * make pending-sync state visible."). `navigator.onLine` plus the
 * `online`/`offline` window events is the simplest reliable signal for a
 * demo — it correctly reports actual network loss (e.g. Wi-Fi dropped
 * during a live demo), which is the scenario this exists to protect
 * against. Firestore's own SDK will keep queuing writes locally and
 * automatically resync once connectivity returns; this hook only drives
 * the visible badge, it does not change any read/write behavior.
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
    }
    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}
