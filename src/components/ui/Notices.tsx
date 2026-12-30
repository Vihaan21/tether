import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { onNotice, type Notice } from "../../lib/notify";

/** Bottom-of-screen notices from lib/notify.ts. The latest one replaces the one before. */
export function Notices() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => onNotice(setNotice), []);
  useEffect(() => {
    if (!notice || held) return; // stays while someone is reaching for it
    const timer = setTimeout(() => setNotice(null), notice.action ? 8000 : 6000);
    return () => clearTimeout(timer);
  }, [notice, held]);

  return (
    <div role="status" aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 room:bottom-6">
      {notice && (
        <div
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className={`arrive pointer-events-auto flex max-w-md items-center gap-1 rounded-lg border py-1 pl-4 pr-1 text-[15px] text-text-primary ${
            notice.tone === "error" ? "border-danger/50 bg-danger-soft" : "border-border bg-surface-elevated"
          }`}
        >
          <p className="min-w-0 py-1.5 pr-2">{notice.message}</p>
          {notice.action && (
            <button
              type="button"
              onClick={() => {
                notice.action?.run();
                setHeld(false);
                setNotice(null);
              }}
              className="h-9 shrink-0 rounded-md px-3 font-bold text-primary hover:bg-surface-hover"
            >
              {notice.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Close notice"
            onClick={() => {
              setHeld(false);
              setNotice(null);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text-primary"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
