import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, LogOut, UserPlus, WifiOff } from "lucide-react";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { LogoMark } from "../ui/Logo";
import { formatCurrency, formatDateRange } from "../../lib/format";
import { formatTripId } from "../../lib/tripId";
import { isSandboxTrip } from "../../lib/sandbox/store";
import type { Trip, TripAnalysis } from "../../types/trip";

export function TripTopBar({
  trip,
  names,
  onlineUids,
  analysis,
  isOnline,
  onEditWishes,
  onSignOut,
}: {
  trip: Trip;
  names: Record<string, string>;
  onlineUids: Set<string>;
  analysis: TripAnalysis | null;
  isOnline: boolean;
  onEditWishes: () => void;
  onSignOut?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function invite() {
    const link = `${window.location.origin}/trip/${trip.id}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this link and send it to your friends", link);
    }
  }

  return (
    <header className="no-print flex shrink-0 items-center gap-x-5 border-b border-border px-4 py-2.5">
      <Link to="/" aria-label="Tether home" className="rounded-md">
        <LogoMark size={30} />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-extrabold leading-tight tracking-tight">{trip.name}</h1>
        <p className="truncate text-sm text-text-secondary">
          {formatDateRange(trip.startDate, trip.endDate)}, {trip.destination}
        </p>
      </div>

      {!isOnline && (
        <p role="status" className="hidden items-center gap-1.5 text-sm text-warning sm:flex">
          <WifiOff size={14} aria-hidden="true" /> Offline. Changes will sync later.
        </p>
      )}

      <Budget className="hidden w-52 md:block" analysis={analysis} onEdit={onEditWishes} />

      <ul className="hidden -space-x-2 sm:flex" aria-label="Travelers">
        {trip.members.map((uid) => (
          <li key={uid} className="rounded-full ring-2 ring-bg">
            <Avatar name={names[uid] ?? "Traveler"} online={onlineUids.has(uid)} size={30} />
            <span className="sr-only">
              {names[uid] ?? "Traveler"}
              {onlineUids.has(uid) ? ", here now" : ""}
            </span>
          </li>
        ))}
      </ul>

      <Button size="sm" variant="secondary" onClick={() => void invite()} title={`Trip code ${formatTripId(trip.id)}`}>
        {copied ? <Check size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}
        <span className="hidden sm:inline">{copied ? "Link copied" : isSandboxTrip(trip.id) ? "Share demo" : "Invite"}</span>
        <span className="sr-only sm:hidden">Copy invite link</span>
      </Button>
      {onSignOut && (
        <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out" className="rounded-md p-1.5 text-text-muted hover:text-text-primary">
          <LogOut size={16} />
        </button>
      )}
    </header>
  );
}

const STATUS = {
  under: ["bg-success", "On budget"],
  near_limit: ["bg-warning", "Budget is getting tight"],
  over: ["bg-danger", "Over budget"],
  unknown: ["bg-text-muted", "No budget set"],
} as const;

export function Budget({ analysis, className, onEdit }: { analysis: TripAnalysis | null; className: string; onEdit: () => void }) {
  if (!analysis) return null;
  const { estimatedPerPerson, targetPerPerson, status, correctionSuggestion } = analysis.budget;
  const [tone, label] = STATUS[status];
  const ratio = targetPerPerson ? Math.min(1, estimatedPerPerson / targetPerPerson) : 0;
  const spent = `${estimatedPerPerson < 0.5 ? "$0" : formatCurrency(Math.round(estimatedPerPerson))} each`;
  const limit = targetPerPerson ? `of ${formatCurrency(targetPerPerson)}` : "Set a budget";
  return (
    <button type="button" onClick={onEdit} aria-label={targetPerPerson ? `${spent} ${limit}. ${label}. Change the budget` : `${spent} ${limit}`} className={`rounded-md text-left ${className}`} title={correctionSuggestion ?? "Change the budget"}>
      <span className="flex justify-between gap-2 text-sm tabular-nums">
        <span className="font-bold">{spent}</span>{" "}
        <span className="text-text-secondary">
          {targetPerPerson ? limit : <span className="font-semibold text-primary">{limit}</span>}
        </span>
      </span>
      {targetPerPerson ? (
        <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-border">
          <span className={`block h-full rounded-full transition-[width] duration-300 ${tone}`} style={{ width: `${ratio * 100}%` }} />
        </span>
      ) : null}
    </button>
  );
}
