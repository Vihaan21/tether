/**
 * LLM provider interface — docs/SPEC.md Section 13.4.
 * Real provider (xAI Grok) is out of scope for this MVP pass (see
 * docs/SPEC.md Section 26 Phase 5 #2) — USE_MOCK_AI stays true. The
 * interface is defined now so a future GrokLlmProvider is a drop-in.
 */
import type { ExtractedIntent, TripPreference } from "../../types/tripTypes";

export interface LlmProvider {
  extractPreferences(input: {
    message: string;
    existingPreferences: TripPreference[];
    /** Turns "$300 for the weekend" into a daily amount. */
    tripDays?: number;
  }): Promise<ExtractedIntent>;

  generateCommentary?(input: {
    eventType: string;
    facts: Record<string, unknown>;
  }): Promise<string>;
}
