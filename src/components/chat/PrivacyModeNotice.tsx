import { ShieldCheck } from "lucide-react";
import { setPrivacyMode } from "../../lib/actions";
import type { TripSettings } from "../../types/trip";

/**
 * SPEC.md Section 17: "Trip setting: 'Analyze chat for planning' on/off"
 * plus the "notice" requirement from Section 10.3/17. Any trip member may
 * toggle this — it's a shared group setting, not a personal preference.
 */
export function PrivacyModeNotice({
  tripId,
  privacyMode,
}: {
  tripId: string;
  privacyMode: TripSettings["privacyMode"];
}) {
  const isManualOnly = privacyMode === "manual_only";

  return (
    <div className="flex items-start gap-2 border-b border-border bg-surface-elevated/60 px-4 py-2 text-xs text-text-secondary">
      <ShieldCheck size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
      <div className="flex flex-1 items-center justify-between gap-3">
        {isManualOnly ? (
          <p>
            Planning analysis is off. Tether will not automatically read this chat — add preferences
            manually in the panel on the right.
          </p>
        ) : (
          <p>
            Planning analysis is on. Tether reads messages in this trip room to identify travel
            preferences. You can review, edit, or dismiss anything it extracts.
          </p>
        )}
        <button
          type="button"
          onClick={() => void setPrivacyMode(tripId, isManualOnly ? "chat_analysis_on" : "manual_only")}
          className="shrink-0 whitespace-nowrap rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-text-secondary hover:border-primary/40 hover:text-primary"
        >
          {isManualOnly ? "Turn on analysis" : "Turn off analysis"}
        </button>
      </div>
    </div>
  );
}
