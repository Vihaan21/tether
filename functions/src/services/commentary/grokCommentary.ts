/**
 * Optional Grok-generated third-friend commentary — docs/SPEC.md Section
 * 12.6 (Phase 5 stretch item #3). Off by default (`USE_GROK_COMMENTARY`,
 * see functions/src/config.ts) — every call site always has a
 * deterministic template ready as `templateFallback`, so this is never a
 * single point of failure for a demo-critical message.
 *
 * Only ever called from inside a `postAgentMessage(...)` factory (see
 * utils/firestoreHelpers.ts), so a message that's already been posted for
 * a given idempotency key never re-spends a Grok call on retrigger.
 */
import { logger } from "firebase-functions/v2";
import { config } from "../../config";
import { grokLlmProvider } from "../llm/grokLlmProvider";

// SPEC.md Section 12.6: "Keep messages under 45 words."
const MAX_COMMENTARY_WORDS = 45;

export async function withOptionalGrokCommentary(input: {
  eventType: string;
  facts: Record<string, unknown>;
  templateFallback: string;
}): Promise<string> {
  if (!config.useGrokCommentary || !config.grokApiKey) {
    return input.templateFallback;
  }

  try {
    const generated = await grokLlmProvider.generateCommentary({
      eventType: input.eventType,
      facts: input.facts,
    });
    const trimmed = generated.trim();
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    // Reject anything empty or over the spec's word cap rather than trying
    // to truncate it — a truncated sentence could read as a different
    // (possibly wrong) claim than the model intended.
    if (!trimmed || wordCount > MAX_COMMENTARY_WORDS) {
      logger.warn("withOptionalGrokCommentary: response rejected, using template", {
        eventType: input.eventType,
        wordCount,
      });
      return input.templateFallback;
    }
    return trimmed;
  } catch (err) {
    logger.error("withOptionalGrokCommentary: Grok call failed, using template", {
      eventType: input.eventType,
      error: err instanceof Error ? err.message : "unknown error",
    });
    return input.templateFallback;
  }
}
