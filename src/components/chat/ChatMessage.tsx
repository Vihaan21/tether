import { Avatar } from "../ui/Avatar";
import { formatTime } from "../../lib/format";
import type { TripMessage } from "../../types/trip";

export function ChatMessage({ message, isOwn }: { message: TripMessage; isOwn: boolean }) {
  const name = message.senderName ?? "Traveler";

  return (
    <div className={`flex items-start gap-2.5 ${isOwn ? "flex-row-reverse" : ""}`}>
      <Avatar name={name} size={28} />
      <div className={`flex max-w-[75%] flex-col ${isOwn ? "items-end" : "items-start"}`}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-text-secondary">{isOwn ? "You" : name}</span>
          <span className="text-[11px] text-text-muted">{formatTime(message.createdAt)}</span>
        </div>
        <div
          className={`mt-1 rounded-2xl px-3 py-2 text-sm ${
            isOwn
              ? "rounded-tr-sm bg-primary text-on-primary"
              : "rounded-tl-sm bg-surface-elevated text-text-primary"
          }`}
        >
          {message.text}
        </div>
        {/* SPEC.md Section 25: "If Grok fails... Display a neutral message."
            extractedIntentStatus is only ever "failed" after a real extraction
            attempt threw (see extractPreferencesOnMessageWrite.ts's catch
            block) — surfaced here so the sender knows to add preferences
            manually instead of assuming Tether silently understood them. */}
        {message.extractedIntentStatus === "failed" && (
          <p className="mt-1 text-[11px] text-text-muted">
            Tether couldn't analyze this message. You can add preferences manually.
          </p>
        )}
      </div>
    </div>
  );
}
