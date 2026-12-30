/**
 * Picks a stop for free time between two others — docs/SPEC.md Section 12.3.
 *
 * Rules first: anything closed, over what's left of the day's budget, too far
 * to fit, or against a confirmed constraint is dropped. The rest are ranked on
 * the spec's weights (rating 45%, detour 25%, review volume 15%, group fit
 * 15%), then nudged by context a good friend would notice: lunch at lunchtime,
 * no second museum in a row.
 */
import type { TripPreference } from "../../types/tripTypes";
import type { PlacesProvider } from "../places/placesProvider";
import type { RouteRequest, RoutingProvider } from "../routing/routingProvider";
import { getPreferenceFitScore, getRouteEfficiencyScore } from "../../utils/scoring";
import { confirmedConstraints, fitReasons, isRuledOut, likelyOpen, maxWalkMinutes, minuteOfDay, TYPICAL_VISIT } from "./placeFit";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const reviewVolumeConfidence = (count: number | null | undefined) => clamp((Math.log10((count ?? 0) + 1) / Math.log10(5000)) * 100, 0, 100);

/** Time to settle in and leave again, on each side of a stop. The caller's spare time already allows for one. */
const BUFFER_MINUTES = 10;
const MIN_VISIT_MINUTES = 30;
/** Under this, food next to a meal is eating twice. */
const MEAL_SPACING_MINUTES = 240;

export type GapFillCandidateResult = {
  placeId: string;
  name: string;
  category: string;
  /** Everything it counts as, main kind first. */
  kinds: string[];
  lat: number;
  lng: number;
  rating: number | null;
  reviewCount: number | null;
  costPerPerson: number | null;
  detourMinutes: number;
  toMinutes: number;
  fromMinutes: number;
  /** Longest single walk this stop adds; 0 when both hops go by transit. */
  walkMinutes: number;
  visitMinutes: number;
  score: number;
  reasons: string[];
  providerAttribution?: string | null;
  providerUrl?: string | null;
};

type Point = { lat: number; lng: number };
export type GapFillInput = {
  prev: Point & { endTime: Date; category?: string };
  next: Point & { startTime: Date; category?: string };
  /** Free minutes after travel between the two stops and one buffer. */
  spareMinutes: number;
  confirmedPreferences: TripPreference[];
  /** What is left of the day's budget per person, not the whole day's. */
  budgetPerPerson: number | null;
  excludePlaceIds?: string[];
  /** The trip's destination. */
  anchor?: Point | null;
  /** When meals already in that day's plan start. */
  dayMeals?: Date[];
  timeZone?: string;
};

/** Walks short hops and takes transit for the rest, like the plan itself does. */
export async function quickestSensibleHop(routing: RoutingProvider, request: Omit<RouteRequest, "mode">, walkLimit: number): Promise<{ minutes: number; walk: number }> {
  const walk = (await routing.getTravelTime({ ...request, mode: "walk" })).durationMinutes;
  if (walk <= walkLimit) return { minutes: walk, walk };
  return { minutes: (await routing.getTravelTime({ ...request, mode: "transit" })).durationMinutes, walk: 0 };
}

export async function scoreGapFill(input: GapFillInput, deps: { places: PlacesProvider; routing: RoutingProvider }): Promise<GapFillCandidateResult[]> {
  const { prev, next, spareMinutes, confirmedPreferences: prefs, budgetPerPerson, timeZone } = input;
  const constraints = confirmedConstraints(prefs);
  if (constraints.includes("no_early_mornings") && minuteOfDay(prev.endTime, timeZone) < 540) return [];

  const found = await deps.places.searchCandidates({
    center: { lat: (prev.lat + next.lat) / 2, lng: (prev.lng + next.lng) / 2 },
    anchor: input.anchor,
    categories: [], // scoring handles fit, so don't narrow the search
    radiusMeters: 4000,
    requestedTime: prev.endTime,
    maxPriceLevel: null,
    hardConstraints: constraints,
  });
  const besideMeal = (prev.category === "meal" || next.category === "meal") && spareMinutes < MEAL_SPACING_MINUTES;
  const candidates = found.filter((c) =>
    !input.excludePlaceIds?.includes(c.placeId) &&
    c.openAtRequestedTime !== false &&
    !isRuledOut(c, prefs) &&
    !(besideMeal && c.categories[0] === "food") &&
    (budgetPerPerson == null || (c.estimatedCostPerPerson ?? 0) <= budgetPerPerson));
  if (candidates.length === 0) return [];

  const walkLimit = maxWalkMinutes(prefs);
  const hop = (origin: Point, destination: Point) =>
    quickestSensibleHop(deps.routing, { origin: { lat: origin.lat, lng: origin.lng }, destination: { lat: destination.lat, lng: destination.lng }, departureTime: prev.endTime }, walkLimit);
  const direct = await hop(prev, next);

  const scored = await Promise.all(candidates.map(async (c): Promise<GapFillCandidateResult | null> => {
    const [to, from] = await Promise.all([hop(prev, c), hop(c, next)]);
    const detour = Math.max(0, to.minutes + from.minutes - direct.minutes);
    const main = c.categories[0] ?? "activity";
    const visitMinutes = Math.floor(Math.min(TYPICAL_VISIT[main] ?? 60, spareMinutes - detour - BUFFER_MINUTES));
    if (visitMinutes < (main === "museum" ? 60 : MIN_VISIT_MINUTES)) return null;

    const arrive = new Date(prev.endTime.getTime() + (to.minutes + BUFFER_MINUTES) * 60000);
    if (c.openAtRequestedTime !== true && !likelyOpen(c, arrive, visitMinutes, timeZone)) return null;

    const missedMeal = main === "food" ? missingMeal(arrive, next.startTime, input.dayMeals ?? [], timeZone) : null;
    const repeats = main !== "food" && [prev.category, next.category].includes(main);
    const score =
      0.45 * (c.rating != null ? clamp((c.rating / 5) * 100, 0, 100) : 50) +
      // Judged against an hour at most: having all afternoon free doesn't make a 40-minute detour pleasant.
      0.25 * getRouteEfficiencyScore({ detourMinutes: detour, spareTimeMinutes: Math.min(spareMinutes, 60) }) +
      0.15 * reviewVolumeConfidence(c.reviewCount) +
      0.15 * getPreferenceFitScore({ categories: c.categories, confirmedPreferences: prefs, estimatedCostPerPerson: c.estimatedCostPerPerson, budgetPerPerson, startTime: arrive, timeZone }) +
      (missedMeal ? 8 : 0) - (repeats ? 10 : 0);

    return {
      placeId: c.placeId, name: c.name, category: main, kinds: c.categories, lat: c.lat, lng: c.lng,
      rating: c.rating ?? null, reviewCount: c.reviewCount ?? null, costPerPerson: c.estimatedCostPerPerson ?? null,
      detourMinutes: Math.round(detour), toMinutes: Math.round(to.minutes), fromMinutes: Math.round(from.minutes),
      walkMinutes: Math.round(Math.max(to.walk, from.walk)), visitMinutes,
      score: clamp(score, 0, 100),
      reasons: [
        ...(c.rating != null && c.reviewCount != null ? [`${c.rating.toFixed(1)}/5 from ${c.reviewCount.toLocaleString()} reviews`] : []),
        detour < 1 ? "It's on your way" : `Adds about ${Math.round(detour)} minutes of travel`,
        ...(missedMeal ? [`Covers ${missedMeal}, which the plan is missing`] : []),
        ...fitReasons(c, prefs),
      ],
      providerAttribution: c.providerAttribution ?? null, providerUrl: c.providerUrl ?? null,
    };
  }));
  return scored
    .filter((r): r is GapFillCandidateResult => r !== null)
    .sort((a, b) => b.score - a.score || a.placeId.localeCompare(b.placeId))
    .map((r) => ({ ...r, score: Math.round(r.score) }));
}

/** Lunch or dinner, when the free time spans it and the day has none planned. */
function missingMeal(from: Date, to: Date, planned: Date[], timeZone?: string): "lunch" | "dinner" | null {
  const eats = (after: number, before: number) => planned.some((m) => minuteOfDay(m, timeZone) >= after && minuteOfDay(m, timeZone) < before);
  const start = minuteOfDay(from, timeZone);
  const end = start + (to.getTime() - from.getTime()) / 60000;
  if (start <= 810 && end >= 765 && !eats(660, 930)) return "lunch"; // around 12:45 to 1:30
  if (start <= 1200 && end >= 1140 && !eats(1020, 1320)) return "dinner"; // around 7 to 8
  return null;
}

/** At most two, and only ones that are a real alternative: another kind of place, or clearly another price. */
export function pickAlternatives(ranked: GapFillCandidateResult[]): GapFillCandidateResult[] {
  const [best, ...rest] = ranked;
  if (!best) return [];
  const picked: GapFillCandidateResult[] = [];
  for (const c of rest) {
    const distinct = [best, ...picked].every((p) => p.category !== c.category || Math.abs((p.costPerPerson ?? 0) - (c.costPerPerson ?? 0)) >= 10);
    if (distinct) picked.push(c);
    if (picked.length === 2) break;
  }
  return picked;
}
