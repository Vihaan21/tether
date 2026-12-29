import { useEffect, useState } from "react";
import { onNotice } from "../../lib/notify";

/** Bottom-of-screen failure notices raised by attempt() in lib/notify.ts. */
export function Notices() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => onNotice(setMessage), []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div role="status" aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 room:bottom-6">
      {message && (
        <p className="arrive pointer-events-auto rounded-lg border border-danger/50 bg-danger-soft px-4 py-2.5 text-sm text-text-primary">
          {message}
        </p>
      )}
    </div>
  );
}
