/**
 * Shared TypeScript types for Tether.
 *
 * Source of truth: docs/SPEC.md Section 8 (Data Model) and Section 9
 * (Firestore Structure). Used by both the client (src/) and Cloud Functions
 * (functions/). The client re-exports these from src/types/trip.ts.
 *
 * Firestore stores Timestamps, not JS Dates. Client/server mapping layers
 * are responsible for converting Firestore Timestamp <-> Date at the
 * read/write boundary (see src/lib/firestore.ts / functions/src/utils).
 * These types describe the in-memory shape used by app code.
 */

// ---------------------------------------------------------------------------
// Trip
// ---------------------------------------------------------------------------

export type TripSettings = {
  currency: string;
  budgetPerPerson: number | null;
  pace: "relaxed" | "balanced" | "packed";
  privacyMode: "chat_analysis_on" | "manual_only";
  demoMode?: boolean;
};

export type Trip = {
  id: string;
  name: string;
  destination: string;
  timeZone?: string;
  // Best-effort geocode of `destination` (Section 13.2's places-provider
  // pattern — Google when configured, otherwise falls back to a fixed
  // demo-safe center so the "nearby suggestions" pipeline never depends on
  // a live geocoding call succeeding). Null until ensureTripSuggestions
  // has run once for this trip.
  destinationLat: number | null;
  destinationLng: number | null;
  startDate: Date;
  endDate: Date;
  ownerId: string;
  members: string[];
  settings: TripSettings;
  activePlanVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export type MessageSource = "user" | "agent";

export type TripMessage = {
  id: string;
  senderId: string | "thirdFriend";
  senderName?: string;
  text: string;
  source: MessageSource;
  createdAt: Date;
  relatedStopId?: string | null;
  relatedPollId?: string | null;
  idempotencyKey?: string | null;
  extractedIntentStatus?: "pending" | "processed" | "skipped" | "failed";
};

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export type PreferenceCategory =
  | "interest"
  | "budget"
  | "transport"
  | "constraint"
  | "pace";

export type PreferenceStatus = "suggested" | "confirmed" | "dismissed";

export type TripPreference = {
  id: string;
  category: PreferenceCategory;
  value: string | number | boolean;
  label: string;
  strength: number;
  confidence?: number;
  sourceMessageId?: string | null;
  proposedBy: string | "thirdFriend";
  /** Whose message Tether heard it in. */
  saidBy?: string | null;
  confirmedBy: string[];
  status: PreferenceStatus;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------

export type PollCategory = "transport" | "activity" | "meal" | "budget";

export type DecisionImpact = {
  budget: "lower" | "neutral" | "higher";
  schedule: "saves_time" | "neutral" | "adds_time";
  experience: string;
};

export type PollOption = {
  id: string;
  title: string;
  subtitle?: string;
  costPerPerson?: number | null;
  durationMinutes?: number | null;
  impact: DecisionImpact;
  rationale: string[];
  isBlocked?: boolean;
  blockReason?: string | null;
};

export type TripPoll = {
  relatedStopIds?: string[];
  id: string;
  question: string;
  category: PollCategory;
  options: PollOption[];
  recommendedOptionId: string;
  deadline: Date | null;
  status: "open" | "resolved" | "expired";
  resolutionOptionId?: string | null;
  createdBy: string | "thirdFriend";
  createdAt: Date;
};

export type PollVote = {
  uid: string;
  optionId: string;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Places and stops
// ---------------------------------------------------------------------------

export type StopCategory = "activity" | "meal" | "transport" | "suggestion";
export type StopStatus = "suggested" | "proposed" | "confirmed" | "rejected";

export type PlaceQuality = {
  provider: "mock" | "google" | "foursquare" | "manual";
  rating?: number | null;
  reviewCount?: number | null;
  reviewConfidence?: number | null;
  qualityScore: number;
  priceLevel?: number | null;
  providerAttribution?: string | null;
  providerUrl?: string | null;
};

export type TransportLeg = {
  mode: "walk" | "transit" | "uber" | "rental_car" | "bike" | "ferry" | "other";
  label: string;
  durationMinutes: number;
  estimatedCostPerPerson: number | null;
  distanceMeters?: number | null;
  reliability?: "high" | "medium" | "low";
  scenic?: boolean;
};

export type TripStop = {
  id: string;
  placeId: string;
  name: string;
  category: StopCategory;
  /** What kind of place it is, main one first ("museum", "outdoor"). Missing on older stops. */
  kinds?: string[];
  /** Set on stops that came from a drafted plan, so the whole draft can be undone. */
  draftId?: string | null;
  /** What a swap replaced, so it can be put back. */
  swappedFrom?: Partial<TripStop> | null;
  swappedAt?: Date | null;
  lat: number;
  lng: number;
  day: number;
  startTime: Date;
  endTime: Date;
  estimatedCostPerPerson: number | null;
  transportFromPrevious: TransportLeg | null;
  quality: PlaceQuality;
  fitReasons: string[];
  status: StopStatus;
  createdBy: string | "thirdFriend";
  planVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Conflicts
// ---------------------------------------------------------------------------

export type ConflictType =
  | "travel_time"
  | "opening_hours"
  | "budget"
  | "reservation"
  | "preference";

export type ConflictSeverity = "info" | "warning" | "blocking";

export type TripConflict = {
  id: string;
  type: ConflictType;
  severity: ConflictSeverity;
  affectedStopIds: string[];
  travelTimeMinutes?: number | null;
  availableGapMinutes?: number | null;
  estimatedOverrunMinutes?: number | null;
  explanation: string;
  suggestedFixes: Array<{
    id: string;
    label: string;
    action: "move_stop" | "change_transport" | "swap_stop" | "remove_stop";
    payload?: Record<string, unknown>;
  }>;
  idempotencyKey: string;
  resolved: boolean;
  planVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Recommendations
// ---------------------------------------------------------------------------

export type RecommendationType =
  | "gap_fill"
  | "route_choice"
  | "sunset"
  | "swap"
  | "budget_alert";

export type TripRecommendation = {
  id: string;
  type: RecommendationType;
  proposedStopIds: string[];
  recommendation: Record<string, unknown>;
  explanation: string[];
  relatedStopIds: string[];
  idempotencyKey: string;
  createdAt: Date;
  expiresAt?: Date | null;
  status: "active" | "accepted" | "dismissed";
  planVersion: number;
};

// ---------------------------------------------------------------------------
// Nearby suggestions ("things to do near the destination" browse list,
// distinct from a TripRecommendation — a suggestion is never a forced
// 1-3-1 decision, it's a standing, dismissable browse list a member can
// drag into any day. See functions/src/services/analysis/
// suggestionsAnalysis.ts.)
// ---------------------------------------------------------------------------

export type TripSuggestion = {
  id: string;
  placeId: string;
  name: string;
  category: string;
  /** Every kind of place it counts as; `category` is the main one. */
  categories?: string[];
  servesVegetarianFood?: boolean | null;
  /** Why it suits this group, in plain words. */
  fitReasons?: string[];
  lat: number;
  lng: number;
  rating: number | null;
  reviewCount: number | null;
  estimatedCostPerPerson: number | null;
  priceLevel: number | null;
  score: number;
  providerAttribution: string | null;
  providerUrl: string | null;
  // The stop whose proximity surfaced this suggestion, or null for the
  // initial destination-wide search.
  sourceStopId: string | null;
  status: "active" | "added" | "dismissed";
  // Set by the client alongside status: "added" — which day the member
  // dropped it on, and (via a time picker at drop time) what start time
  // they chose for it, as an ISO instant. The server
  // (onSuggestionAddedToPlan) uses requestedStartTime verbatim when
  // present; it only falls back to auto-placing the stop (end of the
  // day's existing stops, or 10am if the day is empty) when it's null.
  requestedDay: number | null;
  requestedStartTime: string | null;
  requestedByUid: string | null;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Planning analysis (single summary doc)
// ---------------------------------------------------------------------------

export type TripAnalysis = {
  planVersion: number;
  budget: {
    estimatedTotal: number;
    estimatedPerPerson: number;
    targetPerPerson: number | null;
    status: "under" | "near_limit" | "over" | "unknown";
    // SPEC.md Section 12.5: "Include a short recommended correction when
    // over budget." Null whenever status !== "over" or no concrete,
    // data-backed suggestion is available (never fabricated).
    correctionSuggestion: string | null;
  };
  feasibility: {
    conflictCount: number;
    blockingConflictCount: number;
    score: number;
  };
  // SPEC.md Section 27.2 (Phase 5 stretch #6, "preference fairness meter"):
  // a gentle completeness check, never a competitive score between
  // friends — deliberately just an aggregate count + one sentence, no
  // per-member breakdown exposed anywhere in this type.
  fairness: {
    representedCount: number;
    totalMembers: number;
    summary: string;
  };
  preferenceSummary: string[];
  unresolvedDecisionCount: number;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// Extraction (Section 12.1) — shared so client preview + functions agree
// ---------------------------------------------------------------------------

export type ExtractedIntent = {
  intents: Array<{
    category: "interest" | "budget" | "transport" | "constraint" | "pace";
    value: string | number | boolean;
    label: string;
    sentiment: "prefer" | "avoid" | "require" | "uncertain";
    confidence: number;
    sourceQuote: string;
  }>;
  needsClarification: boolean;
  clarificationQuestion?: string;
};
