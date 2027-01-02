/**
 * Browser-only storage for the public demo trip.
 *
 * The /trip/demo room has no backend: state lives in localStorage, and the
 * `storage` event keeps every open tab in sync, so the two-window demo works
 * from any static host. Real trips never touch this file; they go through
 * Firestore. engine.ts holds the behaviour that Cloud Functions provide for
 * real trips.
 */
import { buildDemoBundle, DEMO_MEMBERS } from "../../data/mockTripData";
import type {
  PollVote,
  Trip,
  TripAnalysis,
  TripConflict,
  TripMessage,
  TripPoll,
  TripPreference,
  TripRecommendation,
  TripStop,
  TripSuggestion,
} from "../../types/trip";

export const SANDBOX_TRIP_ID = "demo";

export type SandboxState = {
  trip: Trip;
  messages: TripMessage[];
  preferences: TripPreference[];
  polls: TripPoll[];
  pollVotes: Record<string, PollVote[]>;
  stops: TripStop[];
  conflicts: TripConflict[];
  recommendations: TripRecommendation[];
  suggestions: TripSuggestion[];
  analysis: TripAnalysis;
  /** uid -> last heartbeat, ms. */
  presence: Record<string, number>;
};

const STORAGE_KEY = "tether.demo.v1";
const IDENTITY_KEY = "tether.demo.member";

export const isSandboxTrip = (tripId: string | undefined): boolean => tripId === SANDBOX_TRIP_ID;

const DATE_KEYS = new Set([
  "startDate",
  "endDate",
  "createdAt",
  "updatedAt",
  "startTime",
  "endTime",
  "deadline",
  "expiresAt",
]);

function revive(key: string, value: unknown): unknown {
  return DATE_KEYS.has(key) && typeof value === "string" ? new Date(value) : value;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let state: SandboxState | null = null;
let prepare: (s: SandboxState) => void = () => undefined;

/** engine.ts registers the first analysis pass here, avoiding an import cycle. */
export function onCreate(fn: (s: SandboxState) => void): void {
  prepare = fn;
}

function create(): SandboxState {
  const fresh: SandboxState = {
    ...buildDemoBundle(new Date(), SANDBOX_TRIP_ID),
    suggestions: [],
    presence: {},
  };
  prepare(fresh);
  return fresh;
}

function load(): SandboxState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw, revive) as SandboxState;
    // A demo left over from a past weekend would show a trip that already happened.
    return parsed.trip.startDate.getTime() > Date.now() ? parsed : null;
  } catch {
    return null;
  }
}

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing or full storage: the demo still works in this tab.
  }
}

function emit(): void {
  listeners.forEach((l) => l());
}

export function getState(): SandboxState {
  if (!state) {
    state = load();
    if (!state) {
      state = create();
      save();
    }
  }
  return state;
}

/** Applies a change on top of the latest saved state, then tells every tab. */
export function mutate(change: (s: SandboxState) => void): void {
  const next = structuredClone(load() ?? getState());
  change(next);
  state = next;
  save();
  emit();
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Remembers everything as it is now. Call the result to go back to it. */
export function checkpoint(): () => void {
  const before = structuredClone(getState());
  return () => {
    state = before;
    save();
    emit();
  };
}

/** Starts over. Returns a function that brings the old state back. */
export function resetSandbox(): () => void {
  const undo = checkpoint();
  state = create();
  save();
  emit();
  return undo;
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = load();
    emit();
  });
}

// --- Who this tab is -------------------------------------------------------

export function getSandboxUid(): string {
  const fromUrl = new URLSearchParams(window.location.search).get("as");
  const known = Object.values(DEMO_MEMBERS) as string[];
  if (fromUrl && known.includes(`demo-${fromUrl}`)) {
    sessionStorage.setItem(IDENTITY_KEY, `demo-${fromUrl}`);
  }
  const saved = sessionStorage.getItem(IDENTITY_KEY);
  return saved && known.includes(saved) ? saved : DEMO_MEMBERS.alex;
}

export function setSandboxUid(uid: string): void {
  sessionStorage.setItem(IDENTITY_KEY, uid);
  const url = new URL(window.location.href);
  url.searchParams.delete("as");
  window.history.replaceState(window.history.state, "", url);
  emit();
}
