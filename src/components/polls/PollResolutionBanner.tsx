import { CheckCircle2 } from "lucide-react";
import type { TripPoll } from "../../types/trip";

export function PollResolutionBanner({ poll }: { poll: TripPoll }) {
  if (poll.status !== "resolved" && poll.status !== "expired") return null;

  const resolved = poll.options.find((o) => o.id === poll.resolutionOptionId);

  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--success)]/30 bg-[var(--success)]/10 px-3 py-2 text-sm text-[var(--success)]">
      <CheckCircle2 size={16} aria-hidden="true" />
      {resolved ? (
        <span>Resolved: the group picked {resolved.title}.</span>
      ) : (
        <span>This poll closed without a clear resolution.</span>
      )}
    </div>
  );
}
