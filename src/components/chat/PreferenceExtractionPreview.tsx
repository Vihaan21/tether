import { Loader2 } from "lucide-react";

/**
 * Shows a brief "processing" indicator while a just-sent message is awaiting
 * preference extraction (Section 10.3: "Show processing indicator only
 * while an analysis request is pending"). The real extraction pipeline is a
 * later phase — this renders whenever any message has
 * extractedIntentStatus === "pending".
 */
export function PreferenceExtractionPreview({ pendingCount }: { pendingCount: number }) {
  if (pendingCount === 0) return null;

  return (
    <div className="flex items-center gap-2 border-t border-border bg-surface-elevated/60 px-4 py-2 text-xs text-text-secondary">
      <Loader2 size={13} className="animate-spin text-primary" aria-hidden="true" />
      Tether is scanning for new preferences…
    </div>
  );
}
