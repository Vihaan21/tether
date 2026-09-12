/**
 * DO NOT EDIT DIRECTLY — mirrors /src/data/mockTripData.ts for use inside
 * the functions/ package (Cloud Functions deploy only zips functions/, so
 * this can't import across the package boundary — see the note in
 * functions/src/types/tripTypes.ts). /src/data/mockTripData.ts is the
 * source of truth; re-sync with:
 *   cp src/data/mockTripData.ts functions/src/seed/fixtures.ts
 * and then re-point the import below at "../types/tripTypes".
 *
 * Deterministic local demo fixtures for the seeded "NYC Weekend" trip.
 * Used by functions/src/seed/seedNycWeekend.ts to write this exact shape
 * into Firestore for the live collaborative demo.
 *
 * Dates are plain JS Date objects; the seed script converts them to
 * Firestore Timestamps at write time.
 *
 * Matches docs/SPEC.md Section 18 (Demo Mode and Seed Data) exactly.
 */
import type {
  Trip,
  TripMessage,
  TripPreference,
  TripPoll,
  TripStop,
  TripConflict,
  TripRecommendation,
  TripAnalysis,
} from "../types/tripTypes";

// ---------------------------------------------------------------------------
// Identity constants
// ---------------------------------------------------------------------------

export const DEMO_TRIP_ID = "nyc-weekend";

export const DEMO_MEMBERS = {
  alex: "demo-alex",
  sam: "demo-sam",
  jordan: "demo-jordan",
  taylor: "demo-taylor",
} as const;

export const DEMO_MEMBER_NAMES: Record<string, string> = {
  [DEMO_MEMBERS.alex]: "Alex",
  [DEMO_MEMBERS.sam]: "Sam",
  [DEMO_MEMBERS.jordan]: "Jordan",
  [DEMO_MEMBERS.taylor]: "Taylor",
};

// Trip dates — a Saturday/Sunday NYC weekend. Fixed (not "today") so the
// seeded demo is deterministic across runs.
const DAY_1 = new Date("2026-10-17T00:00:00-04:00");
const DAY_2 = new Date("2026-10-18T00:00:00-04:00");

function atDay1(hour: number, minute = 0): Date {
  const d = new Date(DAY_1);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function atDay2(hour: number, minute = 0): Date {
  const d = new Date(DAY_2);
  d.setHours(hour, minute, 0, 0);
  return d;
}

// ---------------------------------------------------------------------------
// Trip
// ---------------------------------------------------------------------------

export const mockTrip: Trip = {
  id: DEMO_TRIP_ID,
  name: "NYC Weekend",
  destination: "New York City, NY",
  // Matches mockPlacesProvider's candidate cluster / geocode.ts's demo
  // fallback center, so the seed trip's suggestions pipeline never needs a
  // live geocode call.
  destinationLat: 40.7128,
  destinationLng: -74.006,
  startDate: DAY_1,
  endDate: DAY_2,
  ownerId: DEMO_MEMBERS.alex,
  members: [DEMO_MEMBERS.alex, DEMO_MEMBERS.sam, DEMO_MEMBERS.jordan, DEMO_MEMBERS.taylor],
  settings: {
    currency: "USD",
    budgetPerPerson: 120,
    pace: "balanced",
    privacyMode: "chat_analysis_on",
    demoMode: true,
  },
  activePlanVersion: 1,
  createdAt: atDay1(0),
  updatedAt: atDay1(9),
};

// ---------------------------------------------------------------------------
// Messages
// Covers: food, shopping, museum, ~$120/day budget, ferry, no early
// mornings, and an Uber-vs-cheaper-transport preference conflict.
// ---------------------------------------------------------------------------

export const mockMessages: TripMessage[] = [
  {
    id: "msg-1",
    senderId: DEMO_MEMBERS.alex,
    senderName: "Alex",
    text: "Hyped for this trip! I really want great food and some good shopping while we're there.",
    source: "user",
    createdAt: atDay1(8, 0),
    relatedStopId: null,
    relatedPollId: null,
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  },
  {
    id: "msg-2",
    senderId: DEMO_MEMBERS.sam,
    senderName: "Sam",
    text: "Agreed, and can we fit in a museum too? Also let's keep it under $120 a day per person, I'm trying to be reasonable.",
    source: "user",
    createdAt: atDay1(8, 2),
    relatedStopId: null,
    relatedPollId: null,
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  },
  {
    id: "msg-3",
    senderId: DEMO_MEMBERS.jordan,
    senderName: "Jordan",
    text: "A ferry ride would be so fun, we should build that in somewhere.",
    source: "user",
    createdAt: atDay1(8, 5),
    relatedStopId: null,
    relatedPollId: null,
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  },
  {
    id: "msg-4",
    senderId: DEMO_MEMBERS.taylor,
    senderName: "Taylor",
    text: "No early mornings please, I want to actually sleep in on vacation.",
    source: "user",
    createdAt: atDay1(8, 7),
    relatedStopId: null,
    relatedPollId: null,
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  },
  {
    id: "msg-5",
    senderId: DEMO_MEMBERS.alex,
    senderName: "Alex",
    text: "Honestly can we just Uber everywhere? I don't want to deal with the subway with our schedule.",
    source: "user",
    createdAt: atDay1(8, 9),
    relatedStopId: null,
    relatedPollId: "poll-transport-1",
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  },
  {
    id: "msg-6",
    senderId: DEMO_MEMBERS.jordan,
    senderName: "Jordan",
    text: "Ubers add up fast though, especially for four of us. I'd rather do the scenic/cheaper option if it doesn't cost us much time.",
    source: "user",
    createdAt: atDay1(8, 11),
    relatedStopId: null,
    relatedPollId: "poll-transport-1",
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  },
  {
    id: "msg-7",
    senderId: "thirdFriend",
    text: "Heard you all: great food, shopping, a museum, ~$120/day, and a ferry sounds fun. No early mornings noted. I also see a split on Uber vs. a cheaper scenic option — I put together a poll for the group.",
    source: "agent",
    createdAt: atDay1(8, 12),
    relatedStopId: null,
    relatedPollId: "poll-transport-1",
    idempotencyKey: "seed-agent-intro-message",
    extractedIntentStatus: "skipped",
  },
];

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export const mockPreferences: TripPreference[] = [
  {
    id: "pref-food",
    category: "interest",
    value: "great food",
    label: "Great food",
    strength: 0.9,
    confidence: 0.95,
    sourceMessageId: "msg-1",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.alex, DEMO_MEMBERS.sam],
    status: "confirmed",
    createdAt: atDay1(8, 1),
    updatedAt: atDay1(8, 30),
  },
  {
    id: "pref-shopping",
    category: "interest",
    value: "shopping",
    label: "Shopping",
    strength: 0.7,
    confidence: 0.9,
    sourceMessageId: "msg-1",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.alex],
    status: "confirmed",
    createdAt: atDay1(8, 1),
    updatedAt: atDay1(8, 30),
  },
  {
    id: "pref-museum",
    category: "interest",
    value: "museum",
    label: "Museum",
    strength: 0.6,
    confidence: 0.9,
    sourceMessageId: "msg-2",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.sam],
    status: "confirmed",
    createdAt: atDay1(8, 3),
    updatedAt: atDay1(8, 30),
  },
  {
    id: "pref-budget",
    category: "budget",
    value: 120,
    label: "~$120/day per person",
    strength: 1,
    confidence: 0.95,
    sourceMessageId: "msg-2",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.sam, DEMO_MEMBERS.alex, DEMO_MEMBERS.jordan, DEMO_MEMBERS.taylor],
    status: "confirmed",
    createdAt: atDay1(8, 3),
    updatedAt: atDay1(8, 30),
  },
  {
    id: "pref-ferry",
    category: "transport",
    value: "ferry",
    label: "Ferry / scenic ride",
    strength: 0.8,
    confidence: 0.9,
    sourceMessageId: "msg-3",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.jordan],
    status: "confirmed",
    createdAt: atDay1(8, 6),
    updatedAt: atDay1(8, 30),
  },
  {
    id: "pref-no-early-mornings",
    category: "constraint",
    value: "no_early_mornings",
    label: "No early mornings",
    strength: 1,
    confidence: 0.95,
    sourceMessageId: "msg-4",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.taylor],
    status: "confirmed",
    createdAt: atDay1(8, 8),
    updatedAt: atDay1(8, 30),
  },
  {
    id: "pref-uber",
    category: "transport",
    value: "uber",
    label: "Prefers Uber",
    strength: 0.5,
    confidence: 0.8,
    sourceMessageId: "msg-5",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.alex],
    status: "suggested",
    createdAt: atDay1(8, 10),
    updatedAt: atDay1(8, 10),
  },
  {
    id: "pref-cheaper-transport",
    category: "transport",
    value: "cheaper_scenic",
    label: "Prefers cheaper/scenic transport over Uber",
    strength: 0.6,
    confidence: 0.75,
    sourceMessageId: "msg-6",
    proposedBy: "thirdFriend",
    confirmedBy: [DEMO_MEMBERS.jordan],
    status: "suggested",
    createdAt: atDay1(8, 11),
    updatedAt: atDay1(8, 11),
  },
];

// ---------------------------------------------------------------------------
// Poll: transport decision (ferry+subway vs Uber XL vs rental car)
// This is the concrete artifact behind the Alex/Jordan preference conflict.
// ---------------------------------------------------------------------------

export const mockPolls: TripPoll[] = [
  {
    id: "poll-transport-1",
    question: "How should the group get from Lower Manhattan to Brooklyn for dinner?",
    category: "transport",
    options: [
      {
        id: "opt-ferry-subway",
        title: "Ferry + subway",
        subtitle: "Scenic and budget-friendly",
        costPerPerson: 14,
        durationMinutes: 48,
        impact: { budget: "lower", schedule: "neutral", experience: "Scenic waterfront views" },
        rationale: [
          "Matches the group's ferry preference",
          "Keeps dinner on schedule",
        ],
        isBlocked: false,
        blockReason: null,
      },
      {
        id: "opt-uber-xl",
        title: "Uber XL",
        subtitle: "Fastest",
        costPerPerson: 27,
        durationMinutes: 35,
        impact: { budget: "higher", schedule: "saves_time", experience: "Direct and convenient" },
        rationale: [
          "Saves 13 minutes over ferry + subway",
          "Raises the day's projected cost by about $13/person",
        ],
        isBlocked: false,
        blockReason: null,
      },
      {
        id: "opt-rental-car",
        title: "Rental car",
        subtitle: "Flexible",
        costPerPerson: 41,
        durationMinutes: 50,
        impact: { budget: "higher", schedule: "neutral", experience: "Flexible but parking-limited" },
        rationale: [
          "Most expensive option for this leg",
          "Parking and pickup reduce overall value in Manhattan/Brooklyn",
        ],
        isBlocked: false,
        blockReason: null,
      },
    ],
    recommendedOptionId: "opt-ferry-subway",
    deadline: null,
    status: "open",
    resolutionOptionId: null,
    createdBy: "thirdFriend",
    createdAt: atDay1(8, 12),
  },
];

export const mockPollVotes: Record<string, Array<{ uid: string; optionId: string; updatedAt: Date }>> = {
  "poll-transport-1": [
    { uid: DEMO_MEMBERS.alex, optionId: "opt-uber-xl", updatedAt: atDay1(8, 13) },
    { uid: DEMO_MEMBERS.jordan, optionId: "opt-ferry-subway", updatedAt: atDay1(8, 14) },
  ],
};

// ---------------------------------------------------------------------------
// Stops
// Includes: morning activity, museum, distant dinner reservation, one
// impossible travel-time arrangement, a 90-120 min gap, and a suggested
// quality stop with mock rating/reviews.
// ---------------------------------------------------------------------------

export const mockStops: TripStop[] = [
  // Day 1 — morning activity (kept later than "early morning" per constraint)
  {
    id: "stop-morning-activity",
    placeId: "place-highline",
    name: "The High Line",
    category: "activity",
    lat: 40.748,
    lng: -74.0048,
    day: 1,
    startTime: atDay1(10, 0),
    endTime: atDay1(11, 30),
    estimatedCostPerPerson: 0,
    transportFromPrevious: null,
    quality: {
      provider: "mock",
      rating: 4.7,
      reviewCount: 28000,
      reviewConfidence: 0.95,
      qualityScore: 92,
      priceLevel: 0,
      providerAttribution: "Mock Places Data",
      providerUrl: null,
    },
    fitReasons: ["Free outdoor activity", "Good late-morning start, no early wake-up"],
    status: "confirmed",
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
  // Museum stop
  {
    id: "stop-museum",
    placeId: "place-whitney",
    name: "Whitney Museum of American Art",
    category: "activity",
    lat: 40.7395,
    lng: -74.0089,
    day: 1,
    startTime: atDay1(12, 0),
    endTime: atDay1(14, 0),
    estimatedCostPerPerson: 30,
    transportFromPrevious: {
      mode: "walk",
      label: "Walk from the High Line",
      durationMinutes: 8,
      estimatedCostPerPerson: 0,
      distanceMeters: 600,
      reliability: "high",
      scenic: true,
    },
    quality: {
      provider: "mock",
      rating: 4.6,
      reviewCount: 6100,
      reviewConfidence: 0.85,
      qualityScore: 88,
      priceLevel: 2,
      providerAttribution: "Mock Places Data",
      providerUrl: null,
    },
    fitReasons: ["Matches the group's museum interest", "8-minute walk from the High Line"],
    status: "confirmed",
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
  // Impossible travel-time arrangement: dinner reservation too soon after
  // museum given the real distance (Whitney -> DUMBO in 15 minutes is
  // infeasible). This is the seeded conflict-detection demo case.
  {
    id: "stop-dinner-dumbo",
    placeId: "place-dumbo-dinner",
    name: "River & Vine (DUMBO, Brooklyn)",
    category: "meal",
    lat: 40.7033,
    lng: -73.9903,
    day: 1,
    startTime: atDay1(14, 15),
    endTime: atDay1(15, 45),
    estimatedCostPerPerson: 55,
    transportFromPrevious: {
      mode: "transit",
      label: "Subway from the Whitney",
      durationMinutes: 34,
      estimatedCostPerPerson: 2.9,
      distanceMeters: 7200,
      reliability: "medium",
      scenic: false,
    },
    quality: {
      provider: "mock",
      rating: 4.5,
      reviewCount: 1450,
      reviewConfidence: 0.8,
      qualityScore: 84,
      priceLevel: 3,
      providerAttribution: "Mock Places Data",
      providerUrl: null,
    },
    fitReasons: ["Matches the group's great-food interest", "Waterfront views of Manhattan"],
    // Only 15 minutes between museum end (14:00) and dinner start (14:15),
    // but travel takes 34 minutes -> impossible / blocking conflict.
    status: "proposed",
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
  // Day 2 — ferry stop (satisfies ferry preference), followed by a large
  // 90-120 minute gap before the evening plan, feeding gap-fill demo.
  {
    id: "stop-ferry",
    placeId: "place-nyc-ferry",
    name: "NYC Ferry — East River Route",
    category: "transport",
    lat: 40.7038,
    lng: -73.9909,
    day: 2,
    startTime: atDay2(11, 0),
    endTime: atDay2(11, 45),
    estimatedCostPerPerson: 4.5,
    transportFromPrevious: null,
    quality: {
      provider: "mock",
      rating: 4.6,
      reviewCount: 5200,
      reviewConfidence: 0.85,
      qualityScore: 87,
      priceLevel: 1,
      providerAttribution: "Mock Places Data",
      providerUrl: null,
    },
    fitReasons: ["Matches the group's request for scenic transportation", "Budget-friendly"],
    status: "confirmed",
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
  {
    id: "stop-evening-dinner",
    placeId: "place-evening-dinner",
    name: "Smorgasburg Evening Dinner Spot",
    category: "meal",
    lat: 40.7215,
    lng: -73.9575,
    day: 2,
    startTime: atDay2(19, 0),
    endTime: atDay2(20, 30),
    estimatedCostPerPerson: 45,
    transportFromPrevious: {
      mode: "walk",
      label: "Walk from the ferry landing",
      durationMinutes: 12,
      estimatedCostPerPerson: 0,
      distanceMeters: 900,
      reliability: "high",
      scenic: false,
    },
    quality: {
      provider: "mock",
      rating: 4.4,
      reviewCount: 2200,
      reviewConfidence: 0.8,
      qualityScore: 82,
      priceLevel: 2,
      providerAttribution: "Mock Places Data",
      providerUrl: null,
    },
    fitReasons: ["Matches the group's great-food interest", "Fits the $120/day budget target"],
    // Gap between ferry end (11:45) and dinner start (19:00) is intentionally
    // large; the ~90-120 minute *actionable* gap-fill window used for the
    // demo is modeled directly via mockGapFillRecommendation below
    // (spare time computed against the suggested stop's own slot).
    status: "confirmed",
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
  // Suggested quality stop filling the gap between ferry and evening dinner.
  {
    id: "stop-suggested-market",
    placeId: "place-chelsea-market",
    name: "Chelsea Market",
    category: "suggestion",
    // Kept within ~450m of stop-ferry (40.7038, -73.9909) — see src/data/mockTripData.ts.
    lat: 40.7073,
    lng: -73.9908,
    day: 2,
    startTime: atDay2(13, 0),
    endTime: atDay2(14, 30),
    estimatedCostPerPerson: 18,
    transportFromPrevious: {
      mode: "walk",
      label: "Short walk from the ferry landing",
      durationMinutes: 6,
      estimatedCostPerPerson: 0,
      distanceMeters: 450,
      reliability: "high",
      scenic: false,
    },
    quality: {
      provider: "mock",
      rating: 4.6,
      reviewCount: 18700,
      reviewConfidence: 0.92,
      qualityScore: 90,
      priceLevel: 2,
      providerAttribution: "Mock Places Data",
      providerUrl: null,
    },
    fitReasons: [
      "Well-rated and food-friendly",
      "Only a 6-minute detour from your route",
      "Fits the group's shopping and food interests",
    ],
    status: "suggested",
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
];

// ---------------------------------------------------------------------------
// Conflicts — the impossible museum -> DUMBO dinner arrangement above.
// ---------------------------------------------------------------------------

export const mockConflicts: TripConflict[] = [
  {
    id: "conflict-museum-dinner",
    type: "travel_time",
    severity: "blocking",
    affectedStopIds: ["stop-museum", "stop-dinner-dumbo"],
    travelTimeMinutes: 34,
    availableGapMinutes: 15,
    estimatedOverrunMinutes: 29,
    explanation:
      "Quick reality check: getting from the Whitney to River & Vine needs about 34 minutes, but this schedule only leaves 15. I'd move dinner later or swap the route.",
    suggestedFixes: [
      {
        id: "fix-move-dinner",
        label: "Move dinner to 3:00 PM or later",
        action: "move_stop",
        payload: { stopId: "stop-dinner-dumbo", newStartTime: atDay1(15, 0).toISOString() },
      },
      {
        id: "fix-change-transport",
        label: "Switch to a faster transport mode",
        action: "change_transport",
        payload: { stopId: "stop-dinner-dumbo", mode: "uber" },
      },
    ],
    idempotencyKey: "conflict-museum-dinner-v1",
    resolved: false,
    planVersion: 1,
    createdAt: atDay1(0),
    updatedAt: atDay1(0),
  },
];

// ---------------------------------------------------------------------------
// Recommendations — gap-fill suggestion for Chelsea Market.
// ---------------------------------------------------------------------------

export const mockRecommendations: TripRecommendation[] = [
  {
    id: "rec-gapfill-chelsea-market",
    type: "gap_fill",
    proposedStopIds: ["stop-suggested-market"],
    recommendation: {
      placeId: "place-chelsea-market",
      name: "Chelsea Market",
      category: "suggestion",
      costPerPerson: 18,
      detourMinutes: 6,
      rating: 4.6,
      reviewCount: 18700,
    },
    explanation: [
      "You have about 100 free minutes between the ferry and your evening dinner.",
      "Chelsea Market is well-rated, food-friendly, and only a 6-minute detour from your route.",
    ],
    relatedStopIds: ["stop-ferry", "stop-evening-dinner"],
    idempotencyKey: "rec-gapfill-ferry-dinner-v1",
    createdAt: atDay1(0),
    expiresAt: null,
    status: "active",
    planVersion: 1,
  },
];

// ---------------------------------------------------------------------------
// Analysis summary
// ---------------------------------------------------------------------------

export const mockAnalysis: TripAnalysis = {
  planVersion: 1,
  budget: {
    estimatedTotal: (0 + 30 + 55 + 4.5 + 45 + 18) * 4 + 14 * 4, // stops + one poll leg estimate for context
    estimatedPerPerson: 0 + 30 + 55 + 4.5 + 45 + 18 + 14,
    targetPerPerson: 120,
    status: "near_limit",
    correctionSuggestion: null,
  },
  feasibility: {
    conflictCount: 1,
    blockingConflictCount: 1,
    score: 62,
  },
  // Matches SPEC.md Section 27.2's own worked example exactly: each of the
  // 4 seed members has at least one confirmed, high-priority (strength >=
  // 0.8) preference traced back to a message they personally sent
  // (Alex -> great food, Sam -> ~$120/day budget, Jordan -> ferry,
  // Taylor -> no early mornings) — see computeFairness in
  // services/analysis/tripAnalysisCompute.ts for the live version of this
  // same check.
  fairness: {
    representedCount: 4,
    totalMembers: 4,
    summary: "Group balance: 4/4 travelers have at least one high-priority item represented.",
  },
  preferenceSummary: [
    "Great food and shopping are top priorities",
    "One museum stop requested",
    "~$120/day per person budget target",
    "Ferry / scenic transport preferred",
    "No early mornings",
    "Split preference: Uber convenience vs. cheaper scenic transport",
  ],
  unresolvedDecisionCount: 2, // open poll + unresolved conflict
  updatedAt: atDay1(9),
};

// ---------------------------------------------------------------------------
// Aggregate export for convenience (e.g. demo bootstrapping, seed script)
// ---------------------------------------------------------------------------

export const mockTripBundle = {
  trip: mockTrip,
  messages: mockMessages,
  preferences: mockPreferences,
  polls: mockPolls,
  pollVotes: mockPollVotes,
  stops: mockStops,
  conflicts: mockConflicts,
  recommendations: mockRecommendations,
  analysis: mockAnalysis,
};
