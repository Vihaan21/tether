import type { TripPoll, TripPreference, PollVote } from "../../types/tripTypes";
import { estimateRoute } from "../routing/routeModel";

const TRANSPORT_MODE_GROUPS = ["uber", "cheaper_scenic", "ferry", "rental_car", "bike"];

export const STANDARD_TRANSPORT_POLL: Omit<TripPoll, "id" | "createdAt"> = {
  question: "How should the group get between today's stops?",
  category: "transport",
  options: [
    {
      id: "opt-ferry-subway",
      title: "Ferry + subway",
      subtitle: "Scenic and budget-friendly",
      costPerPerson: 14,
      durationMinutes: 48,
      impact: { budget: "lower", schedule: "neutral", experience: "Scenic waterfront views" },
      rationale: ["Matches the group's ferry preference", "Keeps the day on schedule"],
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
      rationale: ["Saves time over ferry + subway", "Raises the day's projected cost"],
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
      rationale: ["Parking reduces overall value in the city"],
      isBlocked: false,
      blockReason: null,
    },
  ],
  recommendedOptionId: "opt-ferry-subway",
  deadline: null,
  status: "open",
  resolutionOptionId: null,
  createdBy: "thirdFriend",
};


export function shouldCreateTransportPoll(preferences: TripPreference[]): boolean {
  const groups = new Set(preferences.filter((p) => p.category === "transport" && p.status === "confirmed").map((p) => String(p.value).toLowerCase()).filter((v) => TRANSPORT_MODE_GROUPS.includes(v)).map((v) => v === "cheaper_scenic" ? "ferry" : v));
  return groups.size >= 2;
}
export function resolvePollOutcome({ poll, votes, memberCount }: {
  poll: TripPoll; votes: PollVote[]; memberCount: number;
}): { status: "open" | "resolved" | "expired"; resolutionOptionId: string | null } {
  if (poll.status !== "open") return { status: poll.status, resolutionOptionId: poll.resolutionOptionId ?? null };
  const eligible = new Set(poll.options.filter((o) => !o.isBlocked).map((o) => o.id));
  const byUid = new Map(votes.map((v) => [v.uid, v.optionId]));
  const tally = new Map<string, number>();
  for (const id of byUid.values()) if (eligible.has(id)) tally.set(id, (tally.get(id) ?? 0) + 1);
  const majority = Math.floor(memberCount / 2) + 1;
  const winner = [...tally].find(([, count]) => count >= majority)?.[0];
  if (memberCount > 0 && winner) return { status: "resolved", resolutionOptionId: winner };
  const deadlinePassed = poll.deadline != null && poll.deadline.getTime() <= Date.now();
  const allVoted = memberCount > 0 && byUid.size >= memberCount;
  if (!allVoted && !deadlinePassed) return { status: "open", resolutionOptionId: null };
  const max = Math.max(0, ...tally.values());
  const leaders = [...tally].filter(([, n]) => n === max).map(([id]) => id);
  if (leaders.length === 1) return { status: "resolved", resolutionOptionId: leaders[0] };
  if (eligible.has(poll.recommendedOptionId)) return { status: "resolved", resolutionOptionId: poll.recommendedOptionId };
  return { status: "expired", resolutionOptionId: null };
}

export function transportModeForOption(optionId: string | null): "ferry" | "uber" | "rental_car" | null {
  if (optionId === "opt-ferry-subway") return "ferry";
  if (optionId === "opt-uber-xl") return "uber";
  if (optionId === "opt-rental-car") return "rental_car";
  return null;
}

type Point = { lat: number; lng: number };

/**
 * Quotes each option for the actual leg, using the same travel model that
 * plans it. What the group votes on is then what the plan shows afterwards.
 */
/** Blocks rides over a confirmed price cap, and moves the pick if it was one of them. */
export function applyRideCap<T extends Pick<TripPoll, "options" | "recommendedOptionId">>(poll: T, cap: number | null): T {
  const options = poll.options.map((o) => {
    const over = cap != null && o.costPerPerson != null && o.costPerPerson > cap;
    return { ...o, isBlocked: over, blockReason: over ? `Over your $${cap} limit for a ride` : null };
  });
  const open = options.filter((o) => !o.isBlocked).sort((a, b) => (a.costPerPerson ?? 0) - (b.costPerPerson ?? 0));
  const keep = open.some((o) => o.id === poll.recommendedOptionId) || open.length === 0;
  return { ...poll, options, recommendedOptionId: keep ? poll.recommendedOptionId : open[0].id };
}

export function priceTransportPoll<T extends Pick<TripPoll, "options">>(poll: T, from: Point, to: Point): T {
  const quote = (id: string) => {
    const mode = transportModeForOption(id);
    return mode ? estimateRoute({ origin: from, destination: to, mode }) : null;
  };
  const ferry = quote("opt-ferry-subway");
  const uber = quote("opt-uber-xl");
  const saved = Math.round((uber?.estimatedCostPerPerson ?? 0) - (ferry?.estimatedCostPerPerson ?? 0));
  const slower = (ferry?.durationMinutes ?? 0) - (uber?.durationMinutes ?? 0);
  return {
    ...poll,
    options: poll.options.map((option) => {
      const estimate = quote(option.id);
      if (!estimate) return option;
      let rationale = option.rationale.slice(0, 1);
      if (option.id === "opt-ferry-subway" && saved > 0) rationale.push(`Saves about $${saved} each over an Uber`);
      if (option.id === "opt-uber-xl") {
        rationale = [
          ...(slower > 0 ? [`${slower} minutes faster than the ferry`] : []),
          ...(saved > 0 ? [`Adds about $${saved} each to the day`] : []),
        ];
      }
      return {
        ...option,
        durationMinutes: estimate.durationMinutes,
        costPerPerson: estimate.estimatedCostPerPerson ?? option.costPerPerson,
        rationale,
      };
    }),
  };
}
