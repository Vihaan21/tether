/** What Tether hears in ordinary messages, including what it must not hear. */
import { describe, expect, it } from "vitest";
import { mockLlmProvider } from "../src/services/llm/mockLlmProvider";
import { extractedIntentSchema } from "../src/utils/validation";

const hear = async (message: string) => {
  const result = await mockLlmProvider.extractPreferences({ message });
  expect(extractedIntentSchema.safeParse(result).success).toBe(true);
  return result.intents.map((i) => `${i.category}:${i.value}`).sort();
};

describe("hears", () => {
  it.each([
    ["I want great food and some good shopping", ["interest:food", "interest:shopping"]],
    ["Can we get pizza one night?", ["interest:food"]],
    ["need good coffee", ["interest:food"]],
    ["I'd love to spend time in a park", ["interest:outdoors"]],
    ["let's see an art gallery", ["interest:museum"]],
    ["Is there a good skyline view?", ["interest:scenic"]],
    ["live music would be amazing", ["interest:nightlife"]],
    ["a flea market would be cool", ["interest:local_markets"]],
    ["A ferry ride would be so fun", ["transport:ferry"]],
    ["Can we just Uber to dinner?", ["transport:uber"]],
    ["I'm vegetarian", ["constraint:vegetarian"]],
    ["I need gluten-free options", ["constraint:gluten_free"]],
    ["nothing before 10am please", ["constraint:no_early_mornings"]],
    ["I'm not a morning person", ["constraint:no_early_mornings"]],
    ["I can't walk far", ["constraint:limited_walking"]],
    ["not too much walking please", ["constraint:limited_walking"]],
    ["no rides over $40", ["constraint:max_ride_cost_40"]],
    ["keep it under $120 a day", ["budget:120"]],
    ["my budget is $90", ["budget:90"]],
    ["I can do 80 dollars per day", ["budget:80"]],
  ])("%s", async (message, expected) => expect(await hear(message)).toEqual(expected));
});

describe("understands no", () => {
  it.each([
    ["no museums please", ["constraint:avoid_museum"]],
    ["I'm not into shopping", ["constraint:avoid_shopping"]],
    ["I don't want to Uber", ["transport:avoid_uber"]],
    ["no bars or clubs for me", ["constraint:no_nightlife"]],
    ["No museums, but I love shopping", ["constraint:avoid_museum", "interest:shopping"]],
    ["I'm not vegetarian", []],
    ["I can't wait to go shopping", ["interest:shopping"]],
    ["I don't mind museums", []],
  ])("%s", async (message, expected) => expect(await hear(message)).toEqual(expected));
});

describe("does not make things up", () => {
  it.each(["ok sounds good", "The museum ticket is $30", "Dinner was $45 each last time", "Where should we park the car?", "I'll book the hotel, $200 a night", "early mornings are fine now"])(
    "%s", async (message) => {
      const heard = await hear(message);
      expect(heard.filter((h) => !h.startsWith("interest:museum") && !h.startsWith("interest:food"))).toEqual([]);
    });
});
