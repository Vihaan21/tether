/**
 * Shared resilience wrapper for real (network-dependent) provider adapters
 * — docs/SPEC.md Section 25 ("Every integration must fail gracefully").
 *
 * Used by the routing/places provider factories (Phase 5 stretch items #4
 * and #5) to wrap a real provider with automatic fallback to the mock
 * provider on any failure or empty result — so a live Google API outage,
 * quota error, or missing/invalid key degrades a background
 * scoring/recommendation pipeline to demo-quality mock data instead of
 * crashing a trigger or silently producing nothing. This mirrors the same
 * fallback shape already used for the LLM provider (see
 * extractPreferencesOnMessageWrite.ts's Grok-then-mock branch).
 */
import { logger } from "firebase-functions/v2";

export async function withProviderFallback<T>(input: {
  providerName: string;
  primary: () => Promise<T>;
  fallback: () => Promise<T>;
  isEmpty?: (result: T) => boolean;
}): Promise<T> {
  try {
    const result = await input.primary();
    if (input.isEmpty?.(result)) {
      return await input.fallback();
    }
    return result;
  } catch (err) {
    logger.error(`${input.providerName}: primary provider failed, falling back to mock`, {
      error: err instanceof Error ? err.message : "unknown error",
    });
    return input.fallback();
  }
}
