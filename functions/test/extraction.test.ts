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
    ["budget-wise I'm thinking 100 a day", ["budget:100"]],
    ["never been to a jazz club, would love to", ["interest:nightlife"]],
    ["let's do a food tour", ["interest:food"]],
    ["my knees are bad so not a ton of walking", ["constraint:limited_walking"]],
    ["please no 7am starts", ["constraint:no_early_mornings"]],
    ["no more than $25 per uber", ["constraint:max_ride_cost_25"]],
    ["I don't eat meat", ["constraint:vegetarian"]],
    ["I'm allergic to shellfish", ["constraint:no_shellfish"]],
    ["Can't do dairy", ["constraint:no_dairy"]],
    ["I'd rather take the train than uber", ["transport:transit"]],
    ["I'd rather not Uber", ["transport:avoid_uber"]],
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
    ["honestly museums bore me", ["constraint:avoid_museum"]],
    ["museums aren't really my thing", ["constraint:avoid_museum"]],
    ["Not sure about museums", []],
    ["I'm not a big museum person but I'll go if you all want", []],
    ["let's not do the ferry, I get seasick", ["transport:avoid_ferry"]],
    ["I can't wait to go shopping", ["interest:shopping"]],
    ["I don't mind museums", []],
  ])("%s", async (message, expected) => expect(await hear(message)).toEqual(expected));
});

describe("a budget for the whole trip", () => {
  const over = async (message: string, tripDays = 3) => (await mockLlmProvider.extractPreferences({ message, tripDays })).intents.filter((i) => i.category === "budget").map((i) => i.value);
  it.each([
    ["I've got about $300 for the whole weekend", [100]],
    ["Max $1,200 total", [400]],
    ["I can spend $450 on this trip", [150]],
    ["$100 a day, so $300 total", [100]],
    ["The hotel is $600 for the weekend", []],
    ["flights were $300 total", []],
    ["we have $900 total between us", []],
    ["$1200 for the trip for the four of us", []],
    ["parking is $20 total", []],
  ])("%s", async (message, expected) => expect(await over(message)).toEqual(expected));
});

describe("does not make things up", () => {
  it.each(["ok sounds good", "is anyone vegetarian?", "meet at the coffee shop at 9", "can we keep dinner under $40", "I've got about $300 for the whole weekend", "parking will be a nightmare", "The museum ticket is $30", "Dinner was $45 each last time", "Where should we park the car?", "I'll book the hotel, $200 a night", "early mornings are fine now"])(
    "%s", async (message) => {
      const heard = await hear(message);
      expect(heard.filter((h) => !h.startsWith("interest:museum") && !h.startsWith("interest:food"))).toEqual([]);
    });
});
