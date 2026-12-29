import type { PlaceCandidate } from "./placesProvider";

export const CATEGORY_TO_GOOGLE_TYPES: Record<string, string[]> = {
  food: ["restaurant", "cafe", "bakery", "food_court"],
  meal: ["restaurant", "cafe"],
  activity: ["tourist_attraction", "museum", "art_gallery", "aquarium", "zoo"],
  museum: ["museum", "art_gallery"],
  outdoor: ["park", "hiking_area", "botanical_garden", "beach"],
  scenic: ["observation_deck", "scenic_spot", "park", "botanical_garden"],
  shopping: ["shopping_mall", "clothing_store", "department_store", "book_store"],
  market: ["market", "farmers_market", "flea_market", "food_court"],
  nightlife: ["bar", "night_club", "live_music_venue", "wine_bar"],
};
export function normalizePlaceCategories(types: string[], primaryType?: string): string[] {
  function map(type: string): string[] {
    if (type.includes("museum") || type === "art_gallery") return ["museum", "activity"];
    if (["market", "farmers_market", "flea_market"].includes(type)) return ["market", "shopping"];
    if (["supermarket", "grocery_store"].includes(type)) return ["shopping", "food"];
    if (["bar", "night_club", "live_music_venue", "wine_bar", "pub"].includes(type)) return ["nightlife"];
    if (type.includes("restaurant") || ["food", "food_court", "cafe", "coffee_shop", "bakery", "ice_cream_shop"].includes(type)) return ["food"];
    if (["park", "hiking_area", "botanical_garden", "beach", "national_park", "garden"].includes(type)) return ["outdoor", "scenic", "activity"];
    if (type.endsWith("_store") || ["shopping_mall", "shopping"].includes(type)) return ["shopping"];
    if (["observation_deck", "scenic_spot", "scenic"].includes(type)) return ["scenic", "activity"];
    if (["tourist_attraction", "aquarium", "zoo", "amusement_park", "activity"].includes(type)) return ["activity"];
    return [];
  }
  const mapped = [...new Set([...(primaryType ? map(primaryType) : []), ...types.flatMap(map)])];
  return mapped.length ? mapped : ["activity"];
}

type OpeningPoint = { day?: number; hour?: number; minute?: number };
export type OpeningHours = { periods?: Array<{ open?: OpeningPoint; close?: OpeningPoint }> };
export function isOpenAt(hours: OpeningHours | undefined, utcOffsetMinutes: number | undefined, requestedTime?: Date): boolean | null {
  if (!requestedTime || !hours?.periods || utcOffsetMinutes == null) return null;
  if (hours.periods.length === 0) return false;
  const local = new Date(requestedTime.getTime() + utcOffsetMinutes * 60000);
  const minute = local.getUTCDay() * 1440 + local.getUTCHours() * 60 + local.getUTCMinutes();
  const week = 7 * 1440;
  let incomplete = false;
  for (const { open, close } of hours.periods) {
    if (!open || open.day == null) { incomplete = true; continue; }
    if (!close) {
      if (open.day === 0 && (open.hour ?? 0) === 0 && (open.minute ?? 0) === 0) return true;
      incomplete = true;
      continue;
    }
    if (close.day == null) { incomplete = true; continue; }
    const start = open.day * 1440 + (open.hour ?? 0) * 60 + (open.minute ?? 0);
    let end = close.day * 1440 + (close.hour ?? 0) * 60 + (close.minute ?? 0);
    if (end <= start) end += week;
    if ((minute >= start && minute < end) || (minute + week >= start && minute + week < end)) return true;
  }
  return incomplete ? null : false;
}

export function violatesDietaryConstraint(types: string[], name: string, constraints: string[]): boolean {
  if (!constraints.some((c) => /vegetarian|vegan/i.test(c))) return false;
  const text = [...types, name].join(" ");
  if (/vegetarian|vegan|plant.?based/i.test(text)) return false;
  return /steak|barbecue|bbq|seafood|chicken|hamburger|burger|butcher|delicatessen|kebab|lobster|oyster|\bwings\b|meat(?!less)/i.test(text);
}

export type GooglePlace = {
  id?: string; displayName?: { text?: string }; rating?: number; userRatingCount?: number;
  priceLevel?: string; location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string; types?: string[]; primaryType?: string;
  regularOpeningHours?: OpeningHours; utcOffsetMinutes?: number; servesVegetarianFood?: boolean;
};
const PRICE_LEVEL: Record<string, number> = { PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4 };
export function toPlaceCandidate(place: GooglePlace, requestedTime?: Date): PlaceCandidate | null {
  const lat = place.location?.latitude, lng = place.location?.longitude;
  if (!place.id || lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const priceLevel = place.priceLevel ? PRICE_LEVEL[place.priceLevel] ?? null : null;
  return {
    placeId: place.id, name: place.displayName?.text ?? "Unnamed place",
    categories: normalizePlaceCategories(place.types ?? [], place.primaryType), lat, lng,
    rating: place.rating ?? null, reviewCount: place.userRatingCount ?? null, priceLevel,
    estimatedCostPerPerson: priceLevel == null ? null : priceLevel * 15,
    servesVegetarianFood: place.servesVegetarianFood ?? null,
    openAtRequestedTime: isOpenAt(place.regularOpeningHours, place.utcOffsetMinutes, requestedTime),
    providerAttribution: "Google Places", providerUrl: place.googleMapsUri ?? null, imageUrl: null,
  };
}
