/**
 * Places provider interface — docs/SPEC.md Section 13.2.
 * Real providers (Google Places / Foursquare) would implement this same
 * interface; only MockPlacesProvider is implemented for the hackathon.
 */

export type PlaceCandidate = {
  placeId: string;
  name: string;
  categories: string[];
  lat: number;
  lng: number;
  rating?: number | null;
  reviewCount?: number | null;
  priceLevel?: number | null;
  estimatedCostPerPerson?: number | null;
  /** null or missing when the provider doesn't know. */
  openAtRequestedTime?: boolean | null;
  servesVegetarianFood?: boolean | null;
  providerAttribution?: string | null;
  providerUrl?: string | null;
  imageUrl?: string | null;
};

export type PlaceSearchRequest = {
  query?: string;
  center: { lat: number; lng: number };
  /** The trip's destination. Sample places outside New York are laid out around it, so every search sees the same city. */
  anchor?: { lat: number; lng: number } | null;
  categories: string[];
  radiusMeters: number;
  requestedTime?: Date;
  maxPriceLevel?: number | null;
  hardConstraints: string[];
};

export interface PlacesProvider {
  searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]>;
  getPlace(placeId: string): Promise<PlaceCandidate | null>;
}
