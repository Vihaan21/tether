/**
 * Zod schemas validating LLM structured output before it is written to
 * Firestore — docs/SPEC.md Section 12.1. Applied to both the mock extractor
 * output (defensive — catches regressions) and any future real Grok output.
 */
import { z } from "zod";

export const extractedIntentSchema = z.object({
  intents: z.array(
    z.object({
      category: z.enum(["interest", "budget", "transport", "constraint", "pace"]),
      value: z.union([z.string(), z.number(), z.boolean()]),
      label: z.string().min(1),
      sentiment: z.enum(["prefer", "avoid", "require", "uncertain"]),
      confidence: z.number().min(0).max(1),
      sourceQuote: z.string(),
    }),
  ),
  needsClarification: z.boolean(),
  clarificationQuestion: z.string().optional(),
});

export type ValidatedExtractedIntent = z.infer<typeof extractedIntentSchema>;
