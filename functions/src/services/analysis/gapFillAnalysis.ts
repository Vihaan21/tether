import { getPlacesProvider } from "../places/providerFactory";
import { getRoutingProvider } from "../routing/providerFactory";
import { scoreGapFill, type GapFillInput } from "./gapFillScoring";
export type { GapFillCandidateResult } from "./gapFillScoring";
export function scoreGapFillCandidates(input: GapFillInput) {
  return scoreGapFill(input, { places: getPlacesProvider(), routing: getRoutingProvider() });
}
