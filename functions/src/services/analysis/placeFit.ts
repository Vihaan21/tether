/**
 * Does this place suit this group? One set of answers for gap filling, the
 * nearby list and sunset stops, on the server and in the browser demo.
 * Keep it free of Firebase imports.
 */
import type { TripPreference, TripSettings, TripStop } from "../../types/tripTypes";
import type { PlaceCandidate } from "../places/placesProvider";
import { violatesDietaryConstraint } from "../places/placeModel";
import { sunsetMinute } from "../sunset/mockSunsetProvider";
import { calendarParts } from "../../utils/dateTime";

/** Everything people can say they like, onboarding answers included, and the kinds of place that satisfy it. */
const INTEREST_CATEGORIES: Record<string, string[]> = {
  food: ["food"], local_cuisine: ["food"], street_food: ["food", "market"], fine_dining: ["food"], cafes_desserts: ["food"],
  shopping: ["shopping", "market"], local_markets: ["market"], market: ["market"],
  museum: ["museum"], sightseeing: ["museum", "scenic", "activity"], activity: ["activity"],
  outdoors: ["outdoor"], outdoor: ["outdoor"], relaxation: ["outdoor", "scenic"], scenic: ["scenic"],
  nightlife: ["nightlife"],
};
export const INTEREST_VALUES = Object.keys(INTEREST_CATEGORIES);

export function categoriesForInterest(value: TripPreference["value"]): string[] {
  const key = String(value).toLowerCase();
  return INTEREST_CATEGORIES[key] ?? [key];
}

const confirmed = (prefs: TripPreference[], category: TripPreference["category"]) =>
  prefs.filter((p) => p.status === "confirmed" && p.category === category);
export const confirmedConstraints = (prefs: TripPreference[]) => confirmed(prefs, "constraint").map((p) => String(p.value));

export function matchingInterests(categories: string[], prefs: TripPreference[]): TripPreference[] {
  return confirmed(prefs, "interest").filter((p) => categoriesForInterest(p.value).some((c) => categories.includes(c)));
}

/** 0 to 1: how well a place satisfies what people asked for. Being mainly that kind of place counts for more. */
export function interestStrength(categories: string[], prefs: TripPreference[]): number {
  const total = matchingInterests(categories, prefs).reduce(
    (sum, p) => sum + p.strength * (categoriesForInterest(p.value)[0] === categories[0] ? 1 : 0.8), 0);
  return Math.min(1, total);
}

/** What kind of place a planned stop is. Stops only store a broad category, so the name fills in the rest. */
export function kindOfStop(stop: Pick<TripStop, "category" | "name" | "kinds">): string {
  if (stop.category !== "activity") return stop.category;
  if (stop.kinds?.length) return stop.kinds[0];
  if (/museum|galler/i.test(stop.name)) return "museum";
  if (/\bpark\b|garden|beach/i.test(stop.name)) return "outdoor";
  if (/\bmarket\b/i.test(stop.name)) return "market";
  if (/shop|store|boutique|mall\b/i.test(stop.name)) return "shopping";
  return "activity";
}

/** Everything a planned stop counts as, for checking it against what people asked for. */
export function placeKinds(stop: Pick<TripStop, "category" | "name" | "kinds">): string[] {
  if (stop.kinds?.length) return stop.kinds;
  const kind = kindOfStop(stop);
  return [kind === "meal" ? "food" : kind];
}

/** When the group already eats that day, so nobody is offered a second lunch. */
export function mealTimes(stops: TripStop[], day: number): Date[] {
  return stops.filter((s) => s.day === day && s.status !== "rejected" && s.category === "meal").map((s) => s.startTime);
}

/** A place is out if it breaks anything the group confirmed. What a place mainly is decides: a museum with a café is still a museum. */
export function isRuledOut(place: Pick<PlaceCandidate, "name" | "categories" | "servesVegetarianFood">, prefs: TripPreference[]): boolean {
  const constraints = confirmedConstraints(prefs);
  const main = place.categories[0] ?? "activity";
  if (constraints.includes("no_nightlife") && main === "nightlife") return true;
  for (const c of constraints) {
    if (!c.startsWith("avoid_")) continue;
    const avoided = c.slice("avoid_".length);
    if (main === avoided || categoriesForInterest(avoided)[0] === main) return true;
  }
  if (!place.categories.includes("food") || !constraints.some((c) => /vegetarian|vegan/i.test(c))) return false;
  if (place.servesVegetarianFood != null) return !place.servesVegetarianFood;
  return violatesDietaryConstraint(place.categories, place.name, constraints);
}

const DIET_NAMES: Record<string, string> = { vegan: "vegan", gluten_free: "gluten-free", halal: "halal", kosher: "kosher" };

/** Reasons a person would recognise, plus an honest note where we can't check something that matters. */
export function fitReasons(place: Pick<PlaceCandidate, "categories" | "servesVegetarianFood">, prefs: TripPreference[]): string[] {
  const reasons: string[] = [];
  const labels = [...new Set(matchingInterests(place.categories, prefs).map((p) => p.label.toLowerCase()))];
  if (labels.length) reasons.push(`You asked for ${labels.slice(0, 2).join(" and ")}`);
  if (place.categories.includes("food")) {
    const constraints = confirmedConstraints(prefs);
    if (constraints.includes("vegetarian") && place.servesVegetarianFood) reasons.push("Serves vegetarian food");
    const unchecked = Object.keys(DIET_NAMES).filter((d) => constraints.includes(d)).map((d) => DIET_NAMES[d]);
    for (const c of constraints) {
      const food = /^no_(shellfish|dairy|lactose|(?:pea|tree_)?nuts?|eggs?|soy|fish|sesame|gluten|wheat)$/.exec(c)?.[1];
      if (food) unchecked.push(`${food.replace("_", " ")}-free`);
    }
    if (constraints.includes("vegetarian") && place.servesVegetarianFood == null) unchecked.unshift("vegetarian");
    if (unchecked.length) reasons.push(`Check they do ${unchecked.join(" and ")}`);
  }
  return reasons;
}

const changedAt = (p: TripPreference): number => {
  const at = p.updatedAt as unknown as Date | { toDate?: () => Date } | null | undefined;
  return (at instanceof Date ? at : at?.toDate?.())?.getTime() ?? Infinity; // still being saved, so the newest
};

/** Whose wish it is. Members can't write as Tether, so saidBy is only trusted on what Tether wrote. */
export const ownerOf = (p: TripPreference): string | null => (p.proposedBy === "thirdFriend" ? p.saidBy ?? null : p.proposedBy);

/** Drops budgets somebody has since replaced with a new one of their own. */
export function currentPreferences(prefs: TripPreference[]): TripPreference[] {
  const budgets = confirmed(prefs, "budget");
  return prefs.filter((p) => !budgets.includes(p) || !ownerOf(p) || !budgets.some((o) => o !== p && ownerOf(o) === ownerOf(p) && changedAt(o) > changedAt(p)));
}

/** The daily cap per person. Several people may have named one; the lowest is the one everybody can live with. */
export function dailyBudget(settings: Pick<TripSettings, "budgetPerPerson"> | undefined, prefs: TripPreference[]): number | null {
  const said = confirmed(currentPreferences(prefs), "budget").map((p) => Number(p.value)).filter((n) => Number.isFinite(n) && n > 0);
  return said.length ? Math.min(...said) : settings?.budgetPerPerson ?? null;
}

/** What one person can still spend on a day that already has plans. */
export function budgetLeftOnDay(limit: number | null, stops: TripStop[], day: number): number | null {
  if (limit == null) return null;
  const spent = stops
    .filter((s) => s.day === day && s.status !== "rejected")
    .reduce((sum, s) => sum + (s.estimatedCostPerPerson ?? 0) + (s.transportFromPrevious?.estimatedCostPerPerson ?? 0), 0);
  return Math.max(0, limit - spent);
}

/** Longest walk between two stops before transit makes more sense. */
export function maxWalkMinutes(prefs: TripPreference[]): number {
  return confirmedConstraints(prefs).includes("limited_walking") ? 15 : 30;
}

/** How much free time is worth filling. People who want a relaxed trip like some of it empty. */
export function minGapMinutes(pace: TripSettings["pace"] | undefined, usual = 45): number {
  return pace === "relaxed" ? Math.max(usual, 90) : usual;
}

/** The lowest price anybody capped a ride at ("no rides over $40"). */
export function rideCap(prefs: TripPreference[]): number | null {
  const caps = confirmedConstraints(prefs).map((c) => Number(/^max_ride_cost_(\d+)$/.exec(c)?.[1])).filter((n) => n > 0);
  return caps.length ? Math.min(...caps) : null;
}

// Typical hours, for places whose real hours we don't know. Minutes after midnight.
const TYPICAL_HOURS: Record<string, [number, number]> = {
  museum: [600, 1050], shopping: [600, 1200], market: [540, 1140], outdoor: [420, 1230], scenic: [420, 1320],
  activity: [540, 1140], food: [420, 1320], nightlife: [1020, 1560],
};
export const TYPICAL_VISIT: Record<string, number> = { museum: 90, activity: 60, food: 60, outdoor: 60, scenic: 45, shopping: 45, market: 45, nightlife: 90 };

export function minuteOfDay(date: Date, timeZone?: string): number {
  const { hour, minute } = calendarParts(date, timeZone);
  return hour * 60 + minute;
}

export function likelyOpen(place: { categories: string[]; lat: number; lng: number }, arrive: Date, stayMinutes: number, timeZone?: string): boolean {
  const main = place.categories[0] ?? "activity";
  const [opens, usuallyCloses] = TYPICAL_HOURS[main] ?? TYPICAL_HOURS.activity;
  // Parks are for daylight, with a little dusk.
  const dusk = main === "outdoor" ? (sunsetMinute(place.lat, place.lng, arrive, timeZone) ?? 1440) + 20 : 1440;
  const closes = Math.min(usuallyCloses, dusk);
  const start = minuteOfDay(arrive, timeZone);
  return start >= opens && start + stayMinutes <= closes;
}

/** Slots a new stop into a gap: starts on a five-minute mark and always leaves time to reach the next stop. */
export function slotInGap(input: { prevEnd: Date; nextStart: Date; toMinutes: number; fromMinutes: number; visitMinutes: number; bufferMinutes: number }): { startTime: Date; endTime: Date } {
  const step = 5 * 60000;
  const earliest = input.prevEnd.getTime() + (input.toMinutes + input.bufferMinutes) * 60000;
  const latestEnd = input.nextStart.getTime() - (input.fromMinutes + input.bufferMinutes) * 60000;
  const rounded = Math.ceil(earliest / step) * step;
  const end = Math.min(rounded + input.visitMinutes * 60000, latestEnd);
  // Never negative: a caller with a gap that has since shrunk still gets a real (if tight) slot.
  return { startTime: new Date(rounded), endTime: new Date(Math.max(end, rounded + 15 * 60000)) };
}
