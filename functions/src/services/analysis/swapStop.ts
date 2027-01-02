/**
 * "Something else for this time": places that fit one stop's slot without
 * moving anything around it. Also finds the swap that best gets an
 * over-budget plan back under. Shared by the Cloud Function and the demo.
 */
import type { TripPreference, TripStop } from "../../types/tripTypes";
import type { PlaceCandidate } from "../places/placesProvider";
import { estimateRoute } from "../routing/routeModel";
import { getPreferenceFitScore, getQualityScore } from "../../utils/scoring";
import { budgetLeftOnDay, fitReasons, isRuledOut, kindOfStop, likelyOpen, maxWalkMinutes, minuteOfDay } from "./placeFit";
import { isCafe } from "./draftPlan";
import { mapToStopCategory } from "./suggestionScoring";

const BUFFER = 10;

export type SwapOption = Pick<TripStop, "placeId" | "name" | "category" | "lat" | "lng" | "estimatedCostPerPerson" | "fitReasons"> & {
  kinds: string[];
  rating: number | null;
  reviewCount: number | null;
  score: number;
  /** Per person, travel included. Negative when it costs more. */
  saves: number;
  /** Minutes still missing around this stop. 0 when everything is on time. */
  shortBy: number;
  /** Why it helps, when the current stop is hard to reach. */
  note: string | null;
  providerAttribution: string | null;
  providerUrl: string | null;
};
export type SwapInput = {
  stops: TripStop[];
  candidates: PlaceCandidate[];
  preferences: TripPreference[];
  /** Per person per day. */
  budget: number | null;
  timeZone?: string;
};
/** The fields a swap replaces. Times and the stop's id stay. */
export type SwapFields = Pick<TripStop, "placeId" | "name" | "category" | "kinds" | "lat" | "lng" | "estimatedCostPerPerson" | "quality" | "fitReasons">;

export function swapFields(o: SwapOption): SwapFields {
  return {
    placeId: o.placeId, name: o.name, category: o.category, kinds: o.kinds, lat: o.lat, lng: o.lng,
    estimatedCostPerPerson: o.estimatedCostPerPerson, fitReasons: o.fitReasons,
    quality: {
      provider: o.providerAttribution === "Google Places" ? "google" : "mock", rating: o.rating, reviewCount: o.reviewCount, reviewConfidence: null,
      qualityScore: o.score, priceLevel: null, providerAttribution: o.providerAttribution, providerUrl: o.providerUrl,
    },
  };
}
export function currentFields(s: TripStop): SwapFields {
  const { placeId, name, category, kinds, lat, lng, estimatedCostPerPerson, quality, fitReasons: reasons } = s;
  return { placeId, name, category, kinds: kinds ?? [], lat, lng, estimatedCostPerPerson, quality, fitReasons: reasons };
}

function rank(stop: TripStop, input: SwapInput): SwapOption[] {
  const { stops, preferences: prefs, budget, timeZone } = input;
  const day = stops.filter((s) => s.day === stop.day && s.status !== "rejected").sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  const at = day.findIndex((s) => s.id === stop.id);
  if (at < 0) return [];
  const [prev, next] = [day[at - 1], day[at + 1]];
  const walkLimit = maxWalkMinutes(prefs);
  const hop = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
    const go = (mode: "walk" | "transit") => estimateRoute({ origin: { lat: a.lat, lng: a.lng }, destination: { lat: b.lat, lng: b.lng }, mode });
    const walk = go("walk");
    return walk.durationMinutes <= walkLimit ? walk : go("transit");
  };
  const fares = (place: { lat: number; lng: number }) => (prev ? hop(prev, place).estimatedCostPerPerson ?? 0 : 0) + (next ? hop(place, next).estimatedCostPerPerson ?? 0 : 0);
  type Point = { lat: number; lng: number };
  /** On time with a buffer, or, where the plan is already late, closer than it is now. */
  const reaches = (a: Point, b: Point, minutes: number, today: number) => {
    const travel = hop(a, b).durationMinutes;
    return travel + BUFFER <= minutes || (today + BUFFER > minutes && travel < today);
  };
  const minutes = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 60000;

  const arriving = prev ? hop(prev, stop).durationMinutes : 0;
  const leaving = next ? hop(stop, next).durationMinutes : 0;
  const [gapBefore, gapAfter] = [prev ? minutes(prev.endTime, stop.startTime) : 0, next ? minutes(stop.endTime, next.startTime) : 0];
  const stay = minutes(stop.startTime, stop.endTime);
  const meal = stop.category === "meal";
  const late = minuteOfDay(stop.startTime, timeZone) >= 1140;
  const dinner = minuteOfDay(stop.startTime, timeZone) >= 1020;
  const now = (stop.estimatedCostPerPerson ?? 0) + (stop.transportFromPrevious?.estimatedCostPerPerson ?? 0) + (next?.transportFromPrevious?.estimatedCostPerPerson ?? 0);
  const left = budgetLeftOnDay(budget, stops.filter((s) => s.id !== stop.id), stop.day);
  // A stop somebody took out isn't offered again, and nothing is visited twice.
  const used = new Set(stops.map((s) => s.placeId));
  const seen = new Set<string>();

  return input.candidates.flatMap((c): SwapOption[] => {
    const main = c.categories[0] ?? "activity";
    if (used.has(c.placeId) || seen.has(c.placeId) || isRuledOut(c, prefs)) return [];
    seen.add(c.placeId);
    if (meal !== (main === "food") || (dinner && meal && isCafe(c)) || (main === "nightlife" && !late)) return [];
    if (!likelyOpen(c, stop.startTime, stay, timeZone)) return [];
    if (prev && !reaches(prev, c, gapBefore, arriving)) return [];
    if (next && !reaches(c, next, gapAfter, leaving)) return [];
    const cost = c.estimatedCostPerPerson ?? 0;
    const saves = Math.round((now - cost - fares(c)) * 100) / 100;
    // Already over budget: anything cheaper helps. Otherwise stay inside it.
    if (left != null && cost > left && saves <= 0) return [];
    const preferenceFit = getPreferenceFitScore({ categories: c.categories, confirmedPreferences: prefs, estimatedCostPerPerson: cost, budgetPerPerson: budget });
    const reasons = fitReasons(c, prefs);
    const [to, from] = [prev ? hop(prev, c).durationMinutes : 0, next ? hop(c, next).durationMinutes : 0];
    const shortBy = (prev ? Math.max(0, to + BUFFER - gapBefore) : 0) + (next ? Math.max(0, from + BUFFER - gapAfter) : 0);
    const note =
      prev && arriving + BUFFER > gapBefore ? `${to} min away instead of ${arriving}`
      : next && leaving + BUFFER > gapAfter ? `${from} min to the next stop instead of ${leaving}`
      : null;
    return [{
      placeId: c.placeId, name: c.name, category: mapToStopCategory(c.categories), kinds: c.categories, lat: c.lat, lng: c.lng,
      estimatedCostPerPerson: c.estimatedCostPerPerson ?? null, rating: c.rating ?? null, reviewCount: c.reviewCount ?? null,
      score: getQualityScore({ rating: c.rating, reviewCount: c.reviewCount, preferenceFit }), saves, shortBy, note,
      fitReasons: reasons.length ? reasons : ["Fits the same time"],
      providerAttribution: c.providerAttribution ?? null, providerUrl: c.providerUrl ?? null,
    }];
  });
}

/** Up to three places for this stop's slot, best first, favouring the same kind of thing. */
export function swapOptions(stop: TripStop, input: SwapInput): SwapOption[] {
  const kind = kindOfStop(stop);
  const worth = (o: SwapOption) => o.score + (o.kinds[0] === kind ? 6 : 0) - o.shortBy * 2;
  return rank(stop, input).sort((a, b) => worth(b) - worth(a) || a.placeId.localeCompare(b.placeId)).slice(0, 3);
}

/** The one swap that does most for the budget while costing the least quality. Null when nothing helps by $5 or more. */
export function bestSaving(input: SwapInput, over: number): { stop: TripStop; option: SwapOption } | null {
  const all = input.stops
    .filter((s) => s.status !== "rejected" && s.category !== "transport")
    .flatMap((stop) => rank(stop, input).filter((o) => o.saves >= 5).map((option) => ({ stop, option })));
  // Saving more than needed isn't worth a worse place.
  const worth = ({ option }: (typeof all)[number]) => (Math.min(option.saves, over) / Math.max(over, 1)) * 60 + option.score * 0.6 - option.shortBy + Math.min(option.saves, 60) * 0.05;
  return all.sort((a, b) => worth(b) - worth(a) || a.option.placeId.localeCompare(b.option.placeId))[0] ?? null;
}
