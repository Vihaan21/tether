import { config } from "../../config";
import { fetchJson, ProviderHttpError } from "../../utils/http";
import type { PlaceCandidate, PlaceSearchRequest, PlacesProvider } from "./placesProvider";
import { CATEGORY_TO_GOOGLE_TYPES, toPlaceCandidate, violatesDietaryConstraint, type GooglePlace } from "./placeModel";

const FIELDS = "id,displayName,rating,userRatingCount,priceLevel,location,googleMapsUri,types,primaryType,regularOpeningHours,utcOffsetMinutes";
export class GooglePlacesProvider implements PlacesProvider {
  async searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]> {
    if (!config.googleMapsApiKey) throw new Error("Google Places key is not configured");
    const categories = request.categories.length ? request.categories : ["food", "activity", "outdoor", "shopping", "market", "nightlife"];
    const includedTypes = [...new Set(categories.flatMap((c) => CATEGORY_TO_GOOGLE_TYPES[c] ?? []))];
    // Billed at a higher tier, so only asked for when somebody needs it.
    const fields = request.hardConstraints.some((c) => /vegetarian|vegan/i.test(c)) ? `${FIELDS},servesVegetarianFood` : FIELDS;
    const json = await fetchJson<{ places?: GooglePlace[] }>("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": config.googleMapsApiKey, "X-Goog-FieldMask": fields.split(",").map((f) => `places.${f}`).join(",") },
      body: JSON.stringify({
        includedTypes: includedTypes.length ? includedTypes : CATEGORY_TO_GOOGLE_TYPES.activity,
        maxResultCount: 20,
        locationRestriction: { circle: { center: { latitude: request.center.lat, longitude: request.center.lng }, radius: Math.min(request.radiusMeters, 50000) } },
      }),
    });
    return (json.places ?? [])
      .filter((p) => p.servesVegetarianFood === true || !violatesDietaryConstraint([...(p.types ?? []), p.primaryType ?? ""], p.displayName?.text ?? "", request.hardConstraints))
      .map((p) => toPlaceCandidate(p, request.requestedTime))
      .filter((c): c is PlaceCandidate => c !== null)
      .filter((c) => request.maxPriceLevel == null || (c.priceLevel ?? 0) <= request.maxPriceLevel);
  }
  async getPlace(placeId: string): Promise<PlaceCandidate | null> {
    if (!config.googleMapsApiKey) throw new Error("Google Places key is not configured");
    try {
      const json = await fetchJson<GooglePlace>(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
        headers: { "X-Goog-Api-Key": config.googleMapsApiKey, "X-Goog-FieldMask": FIELDS },
      });
      return toPlaceCandidate(json);
    } catch (error) {
      if (error instanceof ProviderHttpError && error.status === 404) return null;
      throw error;
    }
  }
}
export const googlePlacesProvider = new GooglePlacesProvider();
