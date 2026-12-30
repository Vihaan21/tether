/**
 * Drafts whole days from what the group confirmed.
 *
 * Every plan it returns respects the hard limits: diet, dislikes, the daily
 * budget, typical opening hours, how far people walk, and real travel time
 * between stops. Among those it keeps the best few dozen partial plans at
 * each step (a beam search), so an early choice that spoils dinner loses.
 *
 * Pure and deterministic: the Cloud Function and the browser demo share it.
 */
import type { StopCategory, TripPreference, TripSettings, TripStop } from "../../types/tripTypes";
import type { PlaceCandidate } from "../places/placesProvider";
import { estimateRoute } from "../routing/routeModel";
import { getPreferenceFitScore, getQualityScore } from "../../utils/scoring";
import { categoriesForInterest, confirmedConstraints, fitReasons, isRuledOut, likelyOpen, maxWalkMinutes, minGapMinutes, placeKinds, TYPICAL_VISIT } from "./placeFit";
import { mapToStopCategory } from "./suggestionScoring";

export type DraftStop = Pick<TripStop, "placeId" | "name" | "category" | "lat" | "lng" | "day" | "startTime" | "endTime" | "estimatedCostPerPerson"> & {
  category: StopCategory;
  kinds: string[];
  rating: number | null;
  reviewCount: number | null;
  score: number;
  reasons: string[];
  providerAttribution: string | null;
  providerUrl: string | null;
};
export type DraftStyle = "best" | "cheapest" | "closest";
export type Draft = {
  style: DraftStyle;
  stops: DraftStop[];
  /** Per person, travel included. */
  costPerPerson: number;
  travelMinutes: number;
  /** What it does better than the first draft and what it gives up. Empty for the first. */
  tradeoff: string;
  /** Confirmed wishes no stop covers, in people's own words. */
  missing: string[];
};

export type DraftInput = {
  /** Days to fill, 1-based. */
  days: number[];
  /** The instant of a clock time on a trip day, at the destination. */
  at: (day: number, minuteOfDay: number) => Date;
  candidates: PlaceCandidate[];
  preferences: TripPreference[];
  /** Per person per day. */
  budget: number | null;
  pace: TripSettings["pace"] | undefined;
  /** Stops already planned on other days, and places people removed. */
  planned?: TripStop[];
  excludePlaceIds?: string[];
  timeZone?: string;
};

type Slot = { kind: "visit" | "lunch" | "dinner" | "evening"; from: number; to: number };
const LUNCH: Slot = { kind: "lunch", from: 720, to: 825 };
const DINNER: Slot = { kind: "dinner", from: 1080, to: 1185 };
const EVENING: Slot = { kind: "evening", from: 1200, to: 1290 };
const visit = (from: number, to: number): Slot => ({ kind: "visit", from, to });
const SLOTS: Record<TripSettings["pace"], Slot[]> = {
  relaxed: [LUNCH, visit(840, 930), DINNER],
  balanced: [visit(600, 660), LUNCH, visit(840, 900), visit(945, 1020), DINNER],
  packed: [visit(540, 600), visit(645, 690), LUNCH, visit(810, 870), visit(900, 990), DINNER, EVENING],
};

const WEIGHTS: Record<DraftStyle, { cost: number; travel: number }> = {
  best: { cost: 0.15, travel: 0.6 },
  cheapest: { cost: 1.6, travel: 0.4 },
  closest: { cost: 0.1, travel: 2.2 },
};
const BUFFER = 10;
const BEAM = 60;
/** At most this many partial plans at about the same spend, so frugal ones survive to afford what comes later. */
const PER_SPEND = 12;
/** An empty lunch is worse than an empty afternoon. */
const SKIP_MEAL = 45;
const SKIP_VISIT = 12;
/** Enough above a typical score that an open slot is worth filling. */
const NEUTRAL = 55;
/** Granting a wish for the first time beats a slightly better-rated place. */
const NEW_WISH = 40;
const LINGER: Record<string, number> = { museum: 45, outdoor: 45, scenic: 30, food: 30, activity: 30 };

type Chosen = { slot: Slot["kind"]; place: Scored; day: number; start: number; end: number; travel: number; fare: number };
type Scored = { place: PlaceCandidate; kinds: string[]; quality: number; cost: number };
type State = { picks: Chosen[]; score: number; spent: number; met: Set<string> };

const interests = (prefs: TripPreference[]) => prefs.filter((p) => p.status === "confirmed" && p.category === "interest");
const satisfies = (kinds: string[], wish: TripPreference) => categoriesForInterest(wish.value).some((c) => kinds.includes(c));
const roundUp5 = (n: number) => Math.ceil(n / 5) * 5;

/** Confirmed wishes that nothing in the plan covers yet. */
export function unmetWishes(stops: Array<Pick<TripStop, "category" | "name" | "kinds" | "status">>, prefs: TripPreference[]): TripPreference[] {
  const kinds = stops.filter((s) => s.status !== "rejected").map(placeKinds);
  const seen = new Set<string>();
  return interests(prefs).filter((wish) => {
    const key = String(wish.value);
    if (seen.has(key)) return false;
    seen.add(key);
    return !kinds.some((k) => satisfies(k, wish));
  });
}

export function isCafe(place: PlaceCandidate): boolean {
  return /coffee|caf[eé]|bakery|dessert|ice cream|tea\b/i.test(place.name);
}

function suits(slot: Slot, place: PlaceCandidate): boolean {
  const main = place.categories[0] ?? "activity";
  if (slot.kind === "lunch") return main === "food" || (main === "market" && place.categories.includes("food"));
  if (slot.kind === "dinner") return main === "food" && !isCafe(place);
  if (slot.kind === "evening") return main === "nightlife" || main === "scenic";
  return main !== "food" && main !== "nightlife";
}

function draft(input: DraftInput, style: DraftStyle): Omit<Draft, "tradeoff"> {
  const { preferences: prefs, budget, at, timeZone } = input;
  const constraints = confirmedConstraints(prefs);
  const wishes = interests(prefs);
  const pace = input.pace ?? "balanced";
  const weights = WEIGHTS[style];
  const walkLimit = maxWalkMinutes(prefs);
  const taken = new Set([...(input.excludePlaceIds ?? []), ...(input.planned ?? []).map((s) => s.placeId)]);

  const seen = new Set<string>();
  const pool: Scored[] = input.candidates
    .filter((c) => !taken.has(c.placeId) && !seen.has(c.placeId) && seen.add(c.placeId) && !isRuledOut(c, prefs))
    .map((place) => {
      const cost = place.estimatedCostPerPerson ?? 0;
      const preferenceFit = getPreferenceFitScore({ categories: place.categories, confirmedPreferences: prefs, estimatedCostPerPerson: cost, budgetPerPerson: budget });
      return { place, kinds: place.categories, cost, quality: getQualityScore({ rating: place.rating, reviewCount: place.reviewCount, preferenceFit }) };
    })
    .sort((a, b) => b.quality - a.quality || a.place.placeId.localeCompare(b.place.placeId));

  let slots = SLOTS[pace];
  if (pace !== "packed" && wishes.some((w) => categoriesForInterest(w.value)[0] === "nightlife")) slots = [...slots, EVENING];
  if (constraints.includes("no_early_mornings")) slots = slots.map((s) => (s.from < 630 ? { ...s, from: 630, to: Math.max(s.to, 675) } : s));

  const hops = new Map<string, { minutes: number; fare: number }>();
  const hop = (a: Scored, b: Scored) => {
    const key = `${a.place.placeId}>${b.place.placeId}`;
    let known = hops.get(key);
    if (!known) {
      const route = (mode: "walk" | "transit") => estimateRoute({ origin: a.place, destination: b.place, mode });
      const walk = route("walk");
      const best = walk.durationMinutes <= walkLimit ? walk : route("transit");
      known = { minutes: best.durationMinutes, fare: best.estimatedCostPerPerson ?? 0 };
      hops.set(key, known);
    }
    return known;
  };

  const opens = new Map<string, boolean>();
  const isOpen = (option: Scored, day: number, start: number, length: number) => {
    const key = `${option.place.placeId}|${day}|${start}|${length}`;
    let known = opens.get(key);
    if (known === undefined) opens.set(key, (known = likelyOpen(option.place, at(day, start), length, timeZone)));
    return known;
  };

  const planned = new Set(wishes.map((w) => String(w.value)));
  unmetWishes(input.planned ?? [], prefs).forEach((w) => planned.delete(String(w.value)));
  let beam: State[] = [{ picks: [], score: 0, spent: 0, met: planned }];

  for (const day of input.days) {
    beam = beam.map((s) => ({ ...s, spent: 0 }));
    for (const slot of slots) {
      const next: State[] = [];
      for (const state of beam) {
        const optional = slot.kind === "visit" || slot.kind === "evening";
        next.push({ ...state, score: state.score - (slot.kind === "evening" ? 0 : optional ? SKIP_VISIT : SKIP_MEAL) });
        const last = state.picks.at(-1);
        const prev = last?.day === day ? last : undefined;
        const today = state.picks.filter((p) => p.day === day);

        for (const option of pool) {
          if (!suits(slot, option.place) || state.picks.some((p) => p.place === option)) continue;
          const main = option.kinds[0] ?? "activity";
          const travel = prev ? hop(prev.place, option) : { minutes: 0, fare: 0 };
          const start = roundUp5(Math.max(slot.from, prev ? prev.end + travel.minutes + BUFFER : 0));
          const length = roundUp5(main === "food" ? (slot.kind === "dinner" ? 75 : 60) : TYPICAL_VISIT[main] ?? 60);
          if (start > slot.to || !isOpen(option, day, start, length)) continue;
          const spent = state.spent + option.cost + travel.fare;
          if (budget != null && spent > budget) continue;

          const fresh = wishes.filter((w) => !state.met.has(String(w.value)) && satisfies(option.kinds, w));
          const repeats = main === "food" ? 0 : today.filter((p) => p.place.kinds[0] === main).length * 14 + state.picks.filter((p) => p.place.kinds[0] === main).length * 4;
          const score =
            state.score + option.quality - NEUTRAL + new Set(fresh.map((w) => String(w.value))).size * NEW_WISH -
            repeats - weights.cost * (option.cost + travel.fare) - weights.travel * travel.minutes;
          next.push({
            picks: [...state.picks, { slot: slot.kind, place: option, day, start, end: start + length, travel: travel.minutes, fare: travel.fare }],
            score, spent, met: fresh.length ? new Set([...state.met, ...fresh.map((w) => String(w.value))]) : state.met,
          });
        }
      }
      // Plans made of the same places have the same future; keep the best of each.
      const unique = new Map<string, State>();
      const spends = new Map<number, number>();
      for (const s of next.sort((a, b) => b.score - a.score)) {
        const key = s.picks.map((p) => p.place.place.placeId).sort().join() + "|" + s.picks.at(-1)?.place.place.placeId;
        const spend = Math.floor(s.spent / 15);
        if (unique.has(key) || (spends.get(spend) ?? 0) >= PER_SPEND) continue;
        spends.set(spend, (spends.get(spend) ?? 0) + 1);
        unique.set(key, s);
        if (unique.size === BEAM) break;
      }
      beam = [...unique.values()];
    }
  }

  const picks = beam[0].picks;
  // Linger rather than leave a hole Tether would then ask people to fill.
  picks.forEach((p, i) => {
    const after = picks[i + 1];
    if (!after || after.day !== p.day) return;
    const spare = after.start - p.end - after.travel - BUFFER;
    const most = LINGER[p.place.kinds[0]] ?? 15;
    let extra = Math.min(most, Math.floor(Math.max(0, spare - 15) / 5) * 5);
    if (spare < minGapMinutes(pace) - 10) extra = 0;
    while (extra > 0 && !isOpen(p.place, p.day, p.start, p.end - p.start + extra)) extra -= 5;
    p.end += Math.max(0, extra);
  });

  const stops = picks.map((p, i): DraftStop => {
    const { place, kinds, quality } = p.place;
    const rating = place.rating != null && place.reviewCount != null ? [`${place.rating.toFixed(1)}/5 from ${place.reviewCount.toLocaleString("en-US")} reviews`] : [];
    const asked = fitReasons(place, prefs);
    const start = at(p.day, p.start);
    return {
      placeId: place.placeId, name: place.name, category: p.slot === "lunch" ? "meal" : mapToStopCategory(kinds), kinds, lat: place.lat, lng: place.lng,
      day: p.day, startTime: start, endTime: new Date(start.getTime() + (p.end - p.start) * 60000),
      estimatedCostPerPerson: place.estimatedCostPerPerson ?? null, rating: place.rating ?? null, reviewCount: place.reviewCount ?? null, score: quality,
      reasons: [...(asked.length ? asked : [place.estimatedCostPerPerson === 0 ? "Free to visit" : p.travel > 0 && p.travel <= 15 ? `${p.travel} minutes from ${picks[i - 1].place.place.name}` : "Rounds out the day"]), ...rating],
      providerAttribution: place.providerAttribution ?? null, providerUrl: place.providerUrl ?? null,
    };
  });
  return {
    style, stops,
    costPerPerson: Math.round(picks.reduce((sum, p) => sum + p.place.cost + p.fare, 0) * 100) / 100,
    travelMinutes: picks.reduce((sum, p) => sum + p.travel, 0),
    missing: unmetWishes([...(input.planned ?? []), ...stops.map((s) => ({ ...s, status: "proposed" as const }))], prefs).map((w) => w.label),
  };
}

const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** What a draft gives up next to the first one, said plainly. */
function givesUp(alt: Omit<Draft, "tradeoff">, best: Omit<Draft, "tradeoff">): string {
  const lost = alt.missing.filter((m) => !best.missing.includes(m)).map((m) => m.toLowerCase());
  const average = (d: Omit<Draft, "tradeoff">) => d.stops.reduce((sum, s) => sum + (s.rating ?? 0), 0) / Math.max(1, d.stops.length);
  const parts: string[] = [];
  if (lost.length) parts.push(`leaves out ${list(lost)}`);
  const fewer = best.stops.length - alt.stops.length;
  if (fewer > 0) parts.push(`has ${fewer} fewer ${fewer === 1 ? "stop" : "stops"}`);
  if (alt.travelMinutes - best.travelMinutes >= 10) parts.push(`adds ${alt.travelMinutes - best.travelMinutes} minutes of travel`);
  if (alt.costPerPerson - best.costPerPerson >= 5) parts.push(`costs $${Math.round(alt.costPerPerson - best.costPerPerson)} more each`);
  if (!parts.length) parts.push(average(best) - average(alt) >= 0.05 ? "has slightly lower rated places" : "fits what you asked for a little less");
  return list(parts);
}

/** The recommended draft first, then at most two that are genuinely cheaper or closer together. */
export function draftPlans(input: DraftInput): Draft[] {
  const best = draft(input, "best");
  if (best.stops.length === 0) return [];
  const plans: Draft[] = [{ ...best, tradeoff: "" }];
  const cheaper = draft(input, "cheapest");
  const saves = Math.round(best.costPerPerson - cheaper.costPerPerson);
  if (cheaper.stops.length >= input.days.length * 2 && saves >= 8) plans.push({ ...cheaper, tradeoff: `Saves $${saves} each, but ${givesUp(cheaper, best)}.` });
  const closer = draft(input, "closest");
  const quicker = best.travelMinutes - closer.travelMinutes;
  if (closer.stops.length >= input.days.length * 2 && quicker >= 12) plans.push({ ...closer, tradeoff: `Cuts ${quicker} minutes of travel, but ${givesUp(closer, best)}.` });
  const same = (d: Draft) => d.stops.map((s) => s.placeId).sort().join();
  return plans.filter((d, i) => plans.findIndex((p) => same(p) === same(d)) === i);
}

/** Every kind of place worth searching for when drafting. Rules are applied afterwards. */
export const DRAFT_CATEGORIES = ["food", "museum", "activity", "outdoor", "scenic", "market", "shopping", "nightlife"];
