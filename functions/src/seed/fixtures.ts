/**
 * The "NYC Weekend" demo trip (docs/SPEC.md Section 18).
 *
 * Single source of truth: the Firestore seed script reads it here, and the
 * browser demo re-exports it through src/data/mockTripData.ts. Keep it free
 * of firebase imports so both can load it.
 *
 * Dates are relative (next weekend) so the demo never goes stale and live
 * routing providers never get a departure time in the past. Places and
 * coordinates are real; ratings, prices and review counts are sample data.
 */
import {
  computeBudget,
  computeFairness,
  computeFeasibility,
  computePreferenceSummary,
  computeUnresolvedDecisionCount,
} from "../services/analysis/tripAnalysisCompute";
import { priceTransportPoll } from "../services/analysis/transportPoll";
import type {
  PlaceQuality,
  PollVote,
  Trip,
  TripAnalysis,
  TripConflict,
  TripMessage,
  TripPoll,
  TripPreference,
  TripRecommendation,
  TripStop,
} from "../types/tripTypes";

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

/** Midnight on the next Saturday that is at least two days away. */
function nextSaturday(now: Date): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 2);
  while (d.getDay() !== 6) d.setDate(d.getDate() + 1);
  return d;
}

function sampleQuality(rating: number, reviewCount: number, qualityScore: number, priceLevel: number): PlaceQuality {
  return {
    provider: "mock",
    rating,
    reviewCount,
    reviewConfidence: null,
    qualityScore,
    priceLevel,
    providerAttribution: "Sample data",
    providerUrl: null,
  };
}

export type DemoBundle = {
  trip: Trip;
  messages: TripMessage[];
  preferences: TripPreference[];
  polls: TripPoll[];
  pollVotes: Record<string, PollVote[]>;
  stops: TripStop[];
  conflicts: TripConflict[];
  recommendations: TripRecommendation[];
  analysis: TripAnalysis;
};

export function buildDemoBundle(now: Date = new Date(), tripId: string = DEMO_TRIP_ID): DemoBundle {
  const { alex, sam, jordan, taylor } = DEMO_MEMBERS;
  const day1 = nextSaturday(now);
  const day2 = new Date(day1);
  day2.setDate(day2.getDate() + 1);

  const at = (day: 1 | 2, hour: number, minute = 0): Date => {
    const d = new Date(day === 1 ? day1 : day2);
    d.setHours(hour, minute, 0, 0);
    return d;
  };
  /** The group chat happened just now, not on the trip itself. */
  const ago = (minutes: number): Date => new Date(now.getTime() - minutes * 60000);

  const trip: Trip = {
    id: tripId,
    name: "NYC Weekend",
    destination: "New York City, NY",
    destinationLat: 40.7128,
    destinationLng: -74.006,
    startDate: day1,
    endDate: day2,
    ownerId: alex,
    members: [alex, sam, jordan, taylor],
    settings: {
      currency: "USD",
      budgetPerPerson: 120,
      pace: "balanced",
      privacyMode: "chat_analysis_on",
      demoMode: true,
    },
    activePlanVersion: 1,
    createdAt: ago(60),
    updatedAt: ago(20),
  };

  const userMessage = (
    id: string,
    uid: string,
    minutesAgo: number,
    text: string,
    relatedPollId: string | null = null,
  ): TripMessage => ({
    id,
    senderId: uid,
    senderName: DEMO_MEMBER_NAMES[uid],
    text,
    source: "user",
    createdAt: ago(minutesAgo),
    relatedStopId: null,
    relatedPollId,
    idempotencyKey: null,
    extractedIntentStatus: "processed",
  });
  const agentMessage = (
    id: string,
    minutesAgo: number,
    text: string,
    related: { stopId?: string; pollId?: string } = {},
  ): TripMessage => ({
    id,
    senderId: "thirdFriend",
    text,
    source: "agent",
    createdAt: ago(minutesAgo),
    relatedStopId: related.stopId ?? null,
    relatedPollId: related.pollId ?? null,
    idempotencyKey: id,
    extractedIntentStatus: "skipped",
  });

  const messages: TripMessage[] = [
    userMessage("msg-1", alex, 42, "Ok NYC is happening!! I want great food and some good shopping"),
    userMessage("msg-2", sam, 40, "Can we fit a museum in? And let's keep it under $120 a day each, I'm trying to be reasonable"),
    userMessage("msg-3", jordan, 37, "A ferry ride would be so fun"),
    userMessage("msg-4", taylor, 36, "No early mornings please, I want to actually sleep in"),
    agentMessage(
      "seed-agent-intro-message",
      35,
      "Got it: great food, shopping, a museum, about $120 a day, a ferry ride, and no early mornings. I drafted a weekend around that.",
    ),
    userMessage("msg-5", alex, 31, "Can we just Uber to dinner? I don't want to deal with the subway", "poll-transport-1"),
    userMessage("msg-6", jordan, 29, "Ubers add up fast for four of us though. I'd rather do the scenic way if it doesn't take much longer", "poll-transport-1"),
    agentMessage(
      "poll-transport-1-created",
      28,
      "You're split on getting to dinner, so I made a poll. I'd take the ferry: it costs less and you get the skyline.",
      { pollId: "poll-transport-1" },
    ),
  ];

  const preference = (
    id: string,
    category: TripPreference["category"],
    value: TripPreference["value"],
    label: string,
    strength: number,
    sourceMessageId: string,
    confirmedBy: string[],
    status: TripPreference["status"] = "confirmed",
    confidence = 0.9,
  ): TripPreference => ({
    id,
    category,
    value,
    label,
    strength,
    confidence,
    sourceMessageId,
    proposedBy: "thirdFriend",
    confirmedBy,
    status,
    createdAt: ago(35),
    updatedAt: ago(30),
  });

  const preferences: TripPreference[] = [
    preference("pref-food", "interest", "food", "Great food", 0.9, "msg-1", [alex, sam]),
    preference("pref-shopping", "interest", "shopping", "Shopping", 0.7, "msg-1", [alex]),
    preference("pref-museum", "interest", "museum", "Museums", 0.6, "msg-2", [sam]),
    preference("pref-budget", "budget", 120, "About $120 a day each", 1, "msg-2", [alex, sam, jordan, taylor]),
    preference("pref-ferry", "transport", "ferry", "Ferry or scenic ride", 0.8, "msg-3", [jordan]),
    preference("pref-no-early-mornings", "constraint", "no_early_mornings", "No early mornings", 1, "msg-4", [taylor]),
    preference("pref-uber", "transport", "uber", "Prefers Uber", 0.5, "msg-5", [], "suggested", 0.75),
  ];

  // Costs and times are filled in below from the travel model.
  const draftPolls: TripPoll[] = [
    {
      id: "poll-transport-1",
      question: "How should you get from the Whitney to dinner in Brooklyn?",
      category: "transport",
      options: [
        {
          id: "opt-ferry-subway",
          title: "Ferry + subway",
          subtitle: "Scenic and cheapest",
          costPerPerson: null,
          durationMinutes: null,
          impact: { budget: "lower", schedule: "neutral", experience: "Skyline views from the water" },
          rationale: ["Matches Jordan's ferry request"],
          isBlocked: false,
          blockReason: null,
        },
        {
          id: "opt-uber-xl",
          title: "Uber XL",
          subtitle: "Fastest",
          costPerPerson: null,
          durationMinutes: null,
          impact: { budget: "higher", schedule: "saves_time", experience: "Door to door" },
          rationale: [],
          isBlocked: false,
          blockReason: null,
        },
        {
          id: "opt-rental-car",
          title: "Rental car",
          subtitle: "Most flexible",
          costPerPerson: null,
          durationMinutes: null,
          impact: { budget: "higher", schedule: "neutral", experience: "Flexible, but you have to park" },
          rationale: ["Parking in DUMBO is slow"],
          isBlocked: false,
          blockReason: null,
        },
      ],
      recommendedOptionId: "opt-ferry-subway",
      deadline: null,
      status: "open",
      resolutionOptionId: null,
      createdBy: "thirdFriend",
      createdAt: ago(28),
      relatedStopIds: ["stop-museum", "stop-dinner-dumbo"],
    } as TripPoll,
  ];

  const pollVotes: Record<string, PollVote[]> = {
    "poll-transport-1": [{ uid: jordan, optionId: "opt-ferry-subway", updatedAt: ago(26) }],
  };

  const stopDefaults = {
    createdBy: "thirdFriend",
    planVersion: 1,
    createdAt: ago(35),
    updatedAt: ago(35),
  } as const;

  const stops: TripStop[] = [
    {
      ...stopDefaults,
      id: "stop-chelsea-market",
      placeId: "place-chelsea-market",
      kinds: ["food", "market", "shopping"],
      name: "Chelsea Market",
      category: "meal",
      lat: 40.7424,
      lng: -74.0061,
      day: 1,
      startTime: at(1, 11, 30),
      endTime: at(1, 12, 45),
      estimatedCostPerPerson: 18,
      transportFromPrevious: null,
      quality: sampleQuality(4.6, 18700, 90, 2),
      fitReasons: ["Food and shopping in one stop", "Late enough to sleep in"],
      status: "confirmed",
    },
    {
      ...stopDefaults,
      id: "stop-high-line",
      placeId: "place-highline",
      kinds: ["outdoor", "activity", "scenic"],
      name: "The High Line",
      category: "activity",
      lat: 40.7465,
      lng: -74.0053,
      day: 1,
      startTime: at(1, 13, 10),
      endTime: at(1, 14, 30),
      estimatedCostPerPerson: 0,
      transportFromPrevious: {
        mode: "walk",
        label: "From Chelsea Market",
        durationMinutes: 8,
        estimatedCostPerPerson: 0,
        distanceMeters: 620,
        reliability: "high",
        scenic: true,
      },
      quality: sampleQuality(4.7, 28000, 92, 0),
      fitReasons: ["Free, and on the way to the museum"],
      status: "confirmed",
    },
    {
      ...stopDefaults,
      id: "stop-museum",
      placeId: "place-whitney",
      kinds: ["museum", "activity"],
      name: "Whitney Museum",
      category: "activity",
      lat: 40.7396,
      lng: -74.0089,
      day: 1,
      startTime: at(1, 15, 0),
      endTime: at(1, 17, 30),
      estimatedCostPerPerson: 30,
      transportFromPrevious: {
        mode: "walk",
        label: "From The High Line",
        durationMinutes: 14,
        estimatedCostPerPerson: 0,
        distanceMeters: 1110,
        reliability: "high",
        scenic: true,
      },
      quality: sampleQuality(4.6, 6100, 88, 2),
      fitReasons: ["Sam's museum pick"],
      status: "confirmed",
    },
    // Deliberately impossible: ten minutes to cross into Brooklyn. This is
    // the conflict the demo asks the visitor to fix.
    {
      ...stopDefaults,
      id: "stop-dinner-dumbo",
      placeId: "place-julianas",
      kinds: ["food"],
      name: "Dinner at Juliana's",
      category: "meal",
      lat: 40.7027,
      lng: -73.9934,
      day: 1,
      startTime: at(1, 17, 40),
      endTime: at(1, 19, 10),
      estimatedCostPerPerson: 34,
      transportFromPrevious: {
        mode: "transit",
        label: "From Whitney Museum",
        durationMinutes: 22,
        estimatedCostPerPerson: 2.9,
        distanceMeters: 5800,
        reliability: "medium",
        scenic: false,
      },
      quality: sampleQuality(4.5, 7400, 88, 2),
      fitReasons: ["Matches the group's great-food priority"],
      status: "proposed",
    },
    {
      ...stopDefaults,
      id: "stop-ferry",
      placeId: "place-nyc-ferry",
      kinds: ["scenic"],
      name: "East River Ferry",
      category: "transport",
      lat: 40.7034,
      lng: -73.9948,
      day: 2,
      startTime: at(2, 11, 30),
      endTime: at(2, 12, 15),
      estimatedCostPerPerson: 4.5,
      transportFromPrevious: null,
      quality: sampleQuality(4.6, 5200, 87, 1),
      fitReasons: ["Jordan's ferry ride, for $4.50"],
      status: "confirmed",
    },
    {
      ...stopDefaults,
      id: "stop-domino-park",
      placeId: "place-domino-park",
      kinds: ["outdoor", "activity", "scenic"],
      name: "Domino Park",
      category: "activity",
      lat: 40.7146,
      lng: -73.9677,
      day: 2,
      startTime: at(2, 16, 0),
      endTime: at(2, 17, 30),
      estimatedCostPerPerson: 0,
      transportFromPrevious: {
        mode: "transit",
        label: "From East River Ferry",
        durationMinutes: 16,
        estimatedCostPerPerson: 2.9,
        distanceMeters: 3500,
        reliability: "medium",
        scenic: false,
      },
      quality: sampleQuality(4.7, 6400, 89, 0),
      fitReasons: ["Waterfront views, no ticket needed"],
      status: "confirmed",
    },
    {
      ...stopDefaults,
      id: "stop-evening-dinner",
      placeId: "place-diner",
      kinds: ["food"],
      name: "Dinner at Diner",
      category: "meal",
      lat: 40.7107,
      lng: -73.9654,
      day: 2,
      startTime: at(2, 18, 0),
      endTime: at(2, 19, 30),
      estimatedCostPerPerson: 48,
      transportFromPrevious: {
        mode: "walk",
        label: "From Domino Park",
        durationMinutes: 8,
        estimatedCostPerPerson: 0,
        distanceMeters: 640,
        reliability: "high",
        scenic: false,
      },
      quality: sampleQuality(4.5, 1450, 84, 3),
      fitReasons: ["A short walk from the park"],
      status: "confirmed",
    },
  ];

  const museum = stops.find((x) => x.id === "stop-museum")!;
  const dinner = stops.find((x) => x.id === "stop-dinner-dumbo")!;
  const polls = draftPolls.map((poll) => priceTransportPoll(poll, museum, dinner));

  const conflicts: TripConflict[] = [
    {
      id: "conflict-stop-dinner-dumbo-stop-museum",
      type: "travel_time",
      severity: "blocking",
      affectedStopIds: ["stop-museum", "stop-dinner-dumbo"],
      travelTimeMinutes: 22,
      availableGapMinutes: 10,
      estimatedOverrunMinutes: 22,
      explanation:
        "Whitney Museum to Dinner at Juliana's takes about 22 minutes, but the schedule only leaves 10.",
      suggestedFixes: [
        {
          id: "fix-move-stop",
          label: "Move Dinner at Juliana's later",
          action: "move_stop",
          payload: { stopId: "stop-dinner-dumbo", addMinutes: 22 },
        },
      ],
      idempotencyKey: "conflict-stop-dinner-dumbo-stop-museum",
      resolved: false,
      planVersion: 1,
      createdAt: ago(27),
      updatedAt: ago(27),
    },
  ];

  const recommendations: TripRecommendation[] = [
    {
      id: "rec-gapfill-stop-ferry-stop-domino-park",
      type: "gap_fill",
      proposedStopIds: [],
      recommendation: {
        placeId: "place-time-out-market",
        name: "Time Out Market",
        category: "food",
        lat: 40.7033,
        lng: -73.9917,
        costPerPerson: 22,
        detourMinutes: 3,
        toMinutes: 4,
        fromMinutes: 15,
        visitMinutes: 60,
        rating: 4.5,
        reviewCount: 11200,
        alternatives: [
          {
            placeId: "place-devocion",
            name: "Devoción Coffee",
            category: "food",
            lat: 40.7163,
            lng: -73.9646,
            costPerPerson: 9,
            detourMinutes: 6,
            toMinutes: 17,
            fromMinutes: 5,
            visitMinutes: 60,
            rating: 4.6,
            reviewCount: 3900,
            reasons: [
              "4.6/5 from 3,900 reviews",
              "Adds about 6 minutes of travel",
              "Covers lunch, which the plan is missing",
              "You asked for great food",
            ],
          },
          {
            placeId: "place-brooklyn-flea",
            name: "Brooklyn Flea",
            category: "shopping",
            lat: 40.703,
            lng: -73.9885,
            costPerPerson: 15,
            detourMinutes: 7,
            toMinutes: 9,
            fromMinutes: 14,
            visitMinutes: 45,
            rating: 4.4,
            reviewCount: 3200,
            reasons: [
              "4.4/5 from 3,200 reviews",
              "Adds about 7 minutes of travel",
              "You asked for shopping",
            ],
          },
        ],
      },
      explanation: [
        "You have about 3 hours free between East River Ferry and Domino Park",
        "4.5/5 from 11,200 reviews",
        "Adds about 3 minutes of travel",
        "Covers lunch, which the plan is missing",
        "You asked for great food and shopping",
      ],
      relatedStopIds: ["stop-ferry", "stop-domino-park"],
      idempotencyKey: "rec-gapfill-stop-ferry-stop-domino-park",
      createdAt: ago(27),
      expiresAt: null,
      status: "active",
      planVersion: 1,
    },
  ];

  const analysis: TripAnalysis = {
    planVersion: 1,
    budget: computeBudget(stops, trip.settings, trip.members.length, polls, 2),
    feasibility: computeFeasibility(conflicts),
    fairness: computeFairness(preferences, messages, trip.members),
    preferenceSummary: computePreferenceSummary(preferences),
    unresolvedDecisionCount: computeUnresolvedDecisionCount(polls, conflicts),
    updatedAt: ago(20),
  };

  return { trip, messages, preferences, polls, pollVotes, stops, conflicts, recommendations, analysis };
}

export const mockTripBundle = buildDemoBundle();
