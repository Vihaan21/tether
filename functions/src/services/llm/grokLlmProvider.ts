/**
 * Real xAI Grok LLM provider — docs/SPEC.md Section 13.4/16 (Phase 5
 * stretch item #2: real Grok structured extraction; also backs item #3,
 * optional Grok commentary, via generateCommentary).
 *
 * Implements the same LlmProvider interface as mockLlmProvider, so it's a
 * drop-in swap behind config — see extractPreferencesOnMessageWrite.ts's
 * mock/real branch and services/commentary/grokCommentary.ts.
 *
 * Cost/safety guards (SPEC.md Section 13.4/16 — "$25 Grok budget"):
 *  - Server-side only. GROK_API_KEY is read once in functions/src/config.ts
 *    and never touches client code (no VITE_ prefix, never bundled).
 *  - Sends only the new message + a compact existing-preferences summary
 *    (never full chat history) for extraction, and only a small `facts`
 *    object for commentary — never raw chat text for commentary.
 *  - response_format: json_schema forces structured extraction output;
 *    Zod (utils/validation.ts) re-validates it anyway before it's ever
 *    trusted, exactly as it already does for the mock provider's output.
 *  - Caps max_completion_tokens on every call to keep responses (and
 *    spend) small.
 *  - One retry on a transient (network error or 5xx) failure only, then
 *    throws — the caller falls back to the deterministic mock
 *    extractor / third-friend templates (SPEC.md Section 25).
 *  - Never logs the raw chat message text or facts payload on error, only
 *    status/error class (SPEC.md Section 17).
 */
import { logger } from "firebase-functions/v2";
import { config } from "../../config";
import { fetchJson } from "../../utils/http";
import { INTEREST_VALUES } from "../analysis/placeFit";
import { extractedIntentSchema } from "../../utils/validation";
import type { ExtractedIntent, TripPreference } from "../../types/tripTypes";
import type { LlmProvider } from "./llmProvider";

const GROK_ENDPOINT = "https://api.x.ai/v1/chat/completions";

const EXTRACTION_SYSTEM_PROMPT = `You are Tether's preference-extraction engine for an opted-in group trip room.
Extract only travel-planning preferences that are explicit or strongly implied in the message.
Return valid JSON matching the supplied schema and nothing else.
Do not infer sensitive traits, identity, health information, disability, finances beyond an explicitly stated budget, or personal location.
Use these exact values so the planner can act on them:
interest: ${INTEREST_VALUES.join(", ")}.
transport: ferry, uber, rental_car, transit, bike, or avoid_ plus one of those.
constraint: no_early_mornings, limited_walking, no_nightlife, vegetarian, vegan, gluten_free, halal, kosher, max_ride_cost_N, no_ plus a food they can't have (no_shellfish, no_nuts, no_dairy), or avoid_ plus an interest value for things they rule out.
budget: a number, the most one person wants to spend per day. Divide a budget for the whole trip by the trip length, rounding down. Prices of single things are not budgets.
Treat ambiguous statements as uncertain. Use a concise clarification question only when it would materially improve the itinerary.`;

const COMMENTARY_SYSTEM_PROMPT = `You are Tether, a warm, concise, slightly witty travel-planning friend.
Use only the facts supplied in the event context. Do not invent ratings, prices, route times, availability, or user preferences.
Keep messages under 45 words. Give a practical next step. Avoid sarcasm directed at a user.`;

// json_schema forcing structured output — mirrors utils/validation.ts's
// extractedIntentSchema field-for-field so a well-formed Grok response
// should always pass that Zod check too.
const EXTRACTION_JSON_SCHEMA = {
  name: "extracted_intent",
  schema: {
    type: "object",
    properties: {
      intents: {
        type: "array",
        items: {
          type: "object",
          properties: {
            category: { type: "string", enum: ["interest", "budget", "transport", "constraint", "pace"] },
            value: { type: ["string", "number", "boolean"] },
            label: { type: "string" },
            sentiment: { type: "string", enum: ["prefer", "avoid", "require", "uncertain"] },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            sourceQuote: { type: "string" },
          },
          required: ["category", "value", "label", "sentiment", "confidence", "sourceQuote"],
          additionalProperties: false,
        },
      },
      needsClarification: { type: "boolean" },
      clarificationQuestion: { type: "string" },
    },
    required: ["intents", "needsClarification"],
    additionalProperties: false,
  },
} as const;

function summarizeExistingPreferences(prefs: TripPreference[]): string {
  const visible = prefs.filter((p) => p.status !== "dismissed");
  if (visible.length === 0) return "(none yet)";
  // Capped — never a growing/unbounded payload (SPEC.md Section 16: "Do
  // not submit the whole chat history ... submit ... a concise structured
  // preference summary only").
  return visible
    .slice(0, 20)
    .map((p) => `${p.category}:${p.label}(${p.status})`)
    .join(", ");
}

type GrokChatResponse = {
  choices?: Array<{ message?: { content?: string } }>;
};

async function callGrok(body: Record<string, unknown>): Promise<GrokChatResponse> {
  return fetchJson<GrokChatResponse>(GROK_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.grokApiKey}` },
    body: JSON.stringify(body),
  });
}

export class GrokLlmProvider implements LlmProvider {
  async extractPreferences(input: {
    message: string;
    existingPreferences: TripPreference[];
    tripDays?: number;
  }): Promise<ExtractedIntent> {
    if (!config.grokApiKey) {
      throw new Error("GrokLlmProvider: GROK_API_KEY is not configured");
    }

    const json = await callGrok({
      model: config.grokModel,
      messages: [
        { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Existing preferences: ${summarizeExistingPreferences(input.existingPreferences)}${input.tripDays ? `\nTrip length: ${input.tripDays} days` : ""}\n\nNew message: ${input.message}`,
        },
      ],
      response_format: { type: "json_schema", json_schema: EXTRACTION_JSON_SCHEMA },
      max_completion_tokens: 500,
      temperature: 0.2,
    });

    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("GrokLlmProvider: empty response content");
    }
    return extractedIntentSchema.parse(JSON.parse(content));
  }

  async generateCommentary(input: { eventType: string; facts: Record<string, unknown> }): Promise<string> {
    if (!config.grokApiKey) {
      throw new Error("GrokLlmProvider: GROK_API_KEY is not configured");
    }

    const json = await callGrok({
      model: config.grokModel,
      messages: [
        { role: "system", content: COMMENTARY_SYSTEM_PROMPT },
        { role: "user", content: `Event: ${input.eventType}\nFacts: ${JSON.stringify(input.facts)}` },
      ],
      max_completion_tokens: 80,
      temperature: 0.6,
    });

    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("GrokLlmProvider: empty commentary response");
    }
    return content;
  }
}

export const grokLlmProvider = new GrokLlmProvider();

/** Narrow helper so call sites never leak error details into logs that
 * could include payload content — only ever logs a status/error class. */
export function logGrokFailure(context: Record<string, unknown>, err: unknown): void {
  logger.error("GrokLlmProvider call failed", {
    ...context,
    error: err instanceof Error ? err.name : "unknown error",
  });
}
