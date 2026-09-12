import { WifiOff } from "lucide-react";

/**
 * SPEC.md Section 25: "If Firestore is offline... show an offline status
 * badge. Preserve local user feedback but make pending-sync state
 * visible." Renders nothing while online — calm/quiet by default per
 * Section 11's interaction rules, only surfaces when it matters.
 */
export function ConnectionStatusBadge() {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full border border-danger/40 bg-danger-soft px-2.5 py-1 text-xs font-medium text-danger"
    >
      <WifiOff size={12} aria-hidden="true" />
      Offline — changes will sync when you're back online
    </span>
  );
}
