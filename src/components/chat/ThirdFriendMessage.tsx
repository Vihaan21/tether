import { Sparkles } from "lucide-react";
import { formatTime } from "../../lib/format";
import type { TripMessage } from "../../types/trip";

export function ThirdFriendMessage({ message }: { message: TripMessage }) {
  return (
    <div className="flex items-start gap-2.5">
      <div
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
        aria-hidden="true"
      >
        <Sparkles size={15} />
      </div>
      <div className="flex max-w-[80%] flex-col items-start">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-primary">Tether</span>
          <span className="text-[11px] text-text-muted">{formatTime(message.createdAt)}</span>
        </div>
        <div className="mt-1 rounded-2xl rounded-tl-sm border border-primary/30 bg-primary-soft/60 px-3 py-2 text-sm text-text-primary">
          {message.text}
        </div>
      </div>
    </div>
  );
}
