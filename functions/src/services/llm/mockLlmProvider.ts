/**
 * Deterministic keyword/rule-based mock preference extractor —
 * docs/SPEC.md Section 12.1, used whenever USE_MOCK_AI=true (the default,
 * and the only mode implemented in this MVP pass — see config.ts).
 *
 * This never calls a live LLM. It parses explicit/strongly-implied travel
 * preferences out of a single message using regexes tuned to the demo
 * script in docs/SPEC.md Section 4 step 3 and the seeded chat in
 * functions/src/seed/fixtures.ts, while staying generic enough to catch
 * similar phrasing. Ambiguous statements are marked "uncertain" with lower
 * confidence rather than promoted to a hard constraint.
 */
import type { ExtractedIntent } from "../../types/tripTypes";
import type { LlmProvider } from "./llmProvider";

type Intent = ExtractedIntent["intents"][number];

const NEGATION_RE = /\b(no|not|don't|dont|can't|cant|cannot|never|avoid)\b/i;

function isNegated(message: string, matchIndex: number): boolean {
  const windowStart = Math.max(0, matchIndex - 20);
  return NEGATION_RE.test(message.slice(windowStart, matchIndex));
}

type Rule = {
  category: Intent["category"];
  label: string;
  value: string | ((match: RegExpMatchArray) => string | number);
  re: RegExp;
  sentiment: Intent["sentiment"];
  confidence: number;
  negatedSentiment?: Intent["sentiment"];
};

const RULES: Rule[] = [
  {
    category: "interest",
    label: "Great food",
    value: "food",
    re: /great food|good food|foodie|restaurants?/i,
    sentiment: "prefer",
    confidence: 0.85,
  },
  {
    category: "interest",
    label: "Shopping",
    value: "shopping",
    re: /shopping|\bshop\b/i,
    sentiment: "prefer",
    confidence: 0.85,
  },
  {
    category: "interest",
    label: "Museum",
    value: "museum",
    re: /museum/i,
    sentiment: "prefer",
    confidence: 0.85,
  },
  {
    category: "transport",
    label: "Ferry / scenic ride",
    value: "ferry",
    re: /ferry/i,
    sentiment: "prefer",
    confidence: 0.85,
  },
  {
    category: "transport",
    label: "Prefers Uber",
    value: "uber",
    re: /\buber\b|rideshare|\blyft\b/i,
    sentiment: "prefer",
    negatedSentiment: "avoid",
    confidence: 0.75,
  },
  {
    category: "transport",
    label: "Rental car",
    value: "rental_car",
    re: /rental car|rent a car/i,
    sentiment: "prefer",
    negatedSentiment: "avoid",
    confidence: 0.75,
  },
  {
    category: "transport",
    label: "Biking",
    value: "bike",
    re: /\bbik(e|ing)\b/i,
    sentiment: "prefer",
    confidence: 0.7,
  },
  {
    category: "constraint",
    label: "No early mornings",
    value: "no_early_mornings",
    re: /no early morning|not.{0,15}early|early morning.{0,15}(off|no)|sleep in|(nothing|not|no \w+) before (9|10|11|noon)/i,
    sentiment: "require",
    confidence: 0.9,
  },
  {
    category: "constraint",
    label: "No nightlife",
    value: "no_nightlife",
    re: /no nightlife/i,
    sentiment: "require",
    confidence: 0.85,
  },
  {
    category: "constraint",
    label: "Vegetarian only",
    value: "vegetarian",
    re: /vegetarian/i,
    sentiment: "require",
    confidence: 0.85,
  },
  {
    category: "constraint",
    label: "Vegan only",
    value: "vegan",
    re: /\bvegan\b/i,
    sentiment: "require",
    confidence: 0.85,
  },
  {
    category: "constraint",
    label: "Limited walking",
    value: "limited_walking",
    re: /can'?t walk (that )?far|cannot walk far/i,
    sentiment: "require",
    confidence: 0.85,
  },
];

// Budget patterns handled separately since the value is numeric and needs
// to be parsed out of the match, e.g. "$120 a day" / "under $120/person".
const BUDGET_RE = /\$\s?(\d{2,4})\s*(?:a|\/|per)?\s*(?:day|person)?/i;
const RIDE_CAP_RE = /no rides? over \$\s?(\d{2,4})/i;

export class MockLlmProvider implements LlmProvider {
  async extractPreferences(input: {
    message: string;
    existingPreferences?: unknown[];
  }): Promise<ExtractedIntent> {
    const { message } = input;
    const intents: Intent[] = [];

    for (const rule of RULES) {
      const match = message.match(rule.re);
      if (!match || match.index === undefined) continue;
      const negated = isNegated(message, match.index);
      const sentiment = negated && rule.negatedSentiment ? rule.negatedSentiment : rule.sentiment;
      const value = typeof rule.value === "function" ? rule.value(match) : rule.value;
      intents.push({
        category: rule.category,
        value,
        label: negated && rule.negatedSentiment ? `Avoids ${rule.label.toLowerCase()}` : rule.label,
        sentiment,
        confidence: rule.confidence,
        sourceQuote: match[0],
      });
    }

    const rideCapMatch = message.match(RIDE_CAP_RE);
    if (rideCapMatch) {
      intents.push({
        category: "constraint",
        value: `max_ride_cost_${rideCapMatch[1]}`,
        label: `No rides over $${rideCapMatch[1]}`,
        sentiment: "require",
        confidence: 0.9,
        sourceQuote: rideCapMatch[0],
      });
    } else {
      const budgetMatch = message.match(BUDGET_RE);
      if (budgetMatch) {
        intents.push({
          category: "budget",
          value: Number(budgetMatch[1]),
          label: `~$${budgetMatch[1]}/day per person`,
          sentiment: "require",
          confidence: 0.95,
          sourceQuote: budgetMatch[0],
        });
      }
    }

    // Pace signal — "relaxed"/"packed" phrasing, kept low-confidence/uncertain
    // since it is easy to mis-hear as a hard constraint.
    if (/relax|chill|take it easy/i.test(message)) {
      intents.push({
        category: "pace",
        value: "relaxed",
        label: "Prefers a relaxed pace",
        sentiment: "uncertain",
        confidence: 0.55,
        sourceQuote: message.match(/relax|chill|take it easy/i)?.[0] ?? "",
      });
    }
    if (/pack(ed)? (the )?(day|itinerary|schedule)|jam.?packed/i.test(message)) {
      intents.push({
        category: "pace",
        value: "packed",
        label: "Prefers a packed schedule",
        sentiment: "uncertain",
        confidence: 0.55,
        sourceQuote: message.match(/pack(ed)? (the )?(day|itinerary|schedule)|jam.?packed/i)?.[0] ?? "",
      });
    }

    return {
      intents,
      needsClarification: false,
    };
  }
}

export const mockLlmProvider = new MockLlmProvider();
