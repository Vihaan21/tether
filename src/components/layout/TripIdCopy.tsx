import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { formatTripId } from "../../lib/tripId";

export function TripIdCopy({ tripId, className = "" }: { tripId: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const label = formatTripId(tripId);

  async function copy() {
    try {
      await navigator.clipboard.writeText(tripId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title="Copy trip id for friends to join"
      className={`inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-2 py-1 font-mono text-xs text-text-secondary hover:border-primary/50 hover:text-text-primary ${className}`}
    >
      <span>{label}</span>
      {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
      <span className="sr-only">{copied ? "Copied trip id" : "Copy trip id"}</span>
    </button>
  );
}
