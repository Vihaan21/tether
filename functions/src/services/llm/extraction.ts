import { config } from "../../config";
import { grokLlmProvider, logGrokFailure } from "./grokLlmProvider";
import { mockLlmProvider } from "./mockLlmProvider";
import { extractedIntentSchema } from "../../utils/validation";
import type { TripPreference, ExtractedIntent } from "../../types/tripTypes";

export async function extractWithFallback(input: { message: string; existingPreferences: TripPreference[]; tripDays?: number }): Promise<ExtractedIntent> {
  if (!config.useMockAi && config.grokApiKey) {
    try {
      return extractedIntentSchema.parse(await grokLlmProvider.extractPreferences(input));
    } catch (error) {
      logGrokFailure({ operation: "extraction" }, error);
    }
  }
  return extractedIntentSchema.parse(await mockLlmProvider.extractPreferences(input));
}
