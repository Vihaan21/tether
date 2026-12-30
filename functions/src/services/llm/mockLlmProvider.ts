/**
 * Rule-based preference extractor — docs/SPEC.md Section 12.1. Used whenever
 * USE_MOCK_AI is on (the default) and as the fallback if Grok fails. No
 * network. Everything it hears is only a suggestion until someone confirms it.
 *
 * The rules work clause by clause, so "no museums, but I love shopping" is one
 * no and one yes. When unsure it stays quiet: a missed preference costs a
 * tap, a wrong one costs trust.
 */
import type { ExtractedIntent } from "../../types/tripTypes";
import type { LlmProvider } from "./llmProvider";

type Intent = ExtractedIntent["intents"][number];
type Rule = Pick<Intent, "category" | "label" | "confidence"> & {
  value: string;
  re: RegExp;
  /** What a "no" in front of it means. Leave out to ignore the mention. */
  no?: Pick<Intent, "category" | "value" | "label">;
};

/** Sounds negative, isn't. Blanked out before looking for a "no". */
const NOT_REALLY_NO = /\b(can(?:'|’)?t wait|can(?:'|’)?t get enough|not only|not just|why not|why don(?:'|’)?t we|no problem|no worries|never (?:been|tried|done|seen)|wouldn(?:'|’)?t mind)\b/gi;
/** Neither yes nor no. */
const INDIFFERENT = /\b(don(?:'|’)?t mind|don(?:'|’)?t care|doesn(?:'|’)?t matter|fine with|either way|not sure|not a (?:big|huge))\b/i;
/** A "no" that comes after the thing: "museums bore me". */
const NO_AFTER = /^\W*(?:\w+\W+){0,3}?(?:bores?|boring|overrated|(?:not|\w+n(?:'|’)t) (?:really )?(?:my|our) thing)\b/i;
/** "I'd rather take the train than Uber" only asks for the train. */
const LESS_WANTED = /\b(?:rather|prefer)\b.*?\b(?:than|over)\b.*/i;
const NO = /\b(no|not|don(?:'|’)?t|doesn(?:'|’)?t|can(?:'|’)?t|cannot|never|avoid|skip|hate|without|isn(?:'|’)?t|rather not|sick of|tired of)\b/i;

const avoid = (value: string, label: string): Rule["no"] => ({ category: "constraint", value: `avoid_${value}`, label });
const avoidRide = (value: string, label: string): Rule["no"] => ({ category: "transport", value: `avoid_${value}`, label });

const INTERESTS: Rule[] = [
  { category: "interest", value: "food", label: "Great food", confidence: 0.85, no: avoid("food", "No food stops"),
    re: /\b(?:(?:great|good|amazing|local|best|cheap) (?:food|eats)|food (?:tour|hall|crawl)s?|foodie|restaurants?|street food|pizza|ramen|sushi|tacos?|dumplings|dim sum|bagels?|brunch|coffee|caf[eé]s?|baker(?:y|ies)|desserts?|ice cream)(?![\wé])/i },
  { category: "interest", value: "shopping", label: "Shopping", confidence: 0.85, no: avoid("shopping", "No shopping"), re: /\b(?:shopping|(?<!coffee |tea )shops?|boutiques|thrifting|bookstores?)\b/i },
  { category: "interest", value: "museum", label: "Museums", confidence: 0.85, no: avoid("museum", "No museums"), re: /\b(?:museums?|art galler(?:y|ies)|galler(?:y|ies)|exhibit(?:ion)?s?)\b/i },
  { category: "interest", value: "outdoors", label: "Time outdoors", confidence: 0.8, no: avoid("outdoors", "Nothing outdoors"), re: /\b(?:(?:a|the|some|any|nice|city) parks?|parks|outdoors?|nature|hik(?:e|es|ing)|gardens?|beach(?:es)?|picnic)\b/i },
  { category: "interest", value: "scenic", label: "Great views", confidence: 0.75, re: /\b(?:skyline|views?|viewpoints?|lookouts?|rooftops?|sunset)\b/i },
  { category: "interest", value: "nightlife", label: "Nightlife", confidence: 0.8, no: { category: "constraint", value: "no_nightlife", label: "No nightlife" }, re: /\b(?:nightlife|bars?|clubs|clubbing|live music|jazz|cocktails|partying)\b/i },
  { category: "interest", value: "local_markets", label: "Local markets", confidence: 0.8, no: avoid("local_markets", "No markets"), re: /\b(?:markets|(?:flea|farmers?(?:'|’)?s?|street|night|local) market)\b/i },
  { category: "interest", value: "sightseeing", label: "Sightseeing", confidence: 0.8, re: /\b(?:sightseeing|landmarks?|see the sights)\b/i },
];
const RIDES: Rule[] = [
  { category: "transport", value: "ferry", label: "Ferry / scenic ride", confidence: 0.85, no: avoidRide("ferry", "Avoids the ferry"), re: /\bferr(?:y|ies)\b/i },
  { category: "transport", value: "uber", label: "Prefers Uber", confidence: 0.75, no: avoidRide("uber", "Avoids Uber"), re: /\b(?:ubers?|rideshares?|lyft)\b/i },
  { category: "transport", value: "rental_car", label: "Rental car", confidence: 0.75, no: avoidRide("rental_car", "Avoids renting a car"), re: /\brental car|rent(?:ing)? a car\b/i },
  { category: "transport", value: "transit", label: "Subway or bus", confidence: 0.7, no: avoidRide("transit", "Avoids the subway"), re: /\b(?:subway|metro|trains?|public transit|public transport)\b/i },
  { category: "transport", value: "bike", label: "Biking", confidence: 0.7, no: avoidRide("bike", "Avoids biking"), re: /\b(?:bik(?:e|es|ing)|cycling)\b/i },
];
const DIETS: Rule[] = [
  { category: "constraint", value: "vegetarian", label: "Vegetarian only", confidence: 0.85, re: /\b(?:vegetarian|veggie)\b|(?:don(?:'|’)?t|doesn(?:'|’)?t|can(?:'|’)?t|no longer) eat meat\b/i },
  { category: "constraint", value: "vegan", label: "Vegan only", confidence: 0.85, re: /\bvegan\b/i },
  { category: "constraint", value: "gluten_free", label: "Gluten-free", confidence: 0.85, re: /\b(?:gluten[- ]free|c(?:o)?eliac)\b/i },
  { category: "constraint", value: "halal", label: "Halal only", confidence: 0.8, re: /\bhalal\b/i },
  { category: "constraint", value: "kosher", label: "Kosher only", confidence: 0.8, re: /\bkosher\b/i },
];

/** Limits people phrase as a whole sentence, where "no" is part of the meaning. */
const LIMITS: Array<{ value: string; label: string; confidence: number; re: RegExp }> = [
  { value: "no_early_mornings", label: "No early mornings", confidence: 0.9,
    re: /\b(?:no|not|hate|avoid|skip)\b.{0,12}\bearly\b|not a morning person|sleep(?:ing)? in\b|late starts?\b|\b(?:nothing|not|no \w+) before (?:9|10|11|noon)|\bno [5-8] ?am\b/i },
  { value: "limited_walking", label: "Limited walking", confidence: 0.85,
    re: /(?:can(?:'|’)?t|cannot|don(?:'|’)?t want to|rather not|hate to) walk (?:(?:that|too|very|so) )?(?:far|much|a lot|long)|\b(?:not (?:too much|that much|much|a (?:ton|lot) of)|no long|limited|minimal|less|no) walk(?:ing|s)\b|hate walking/i },
];

/** Splits where the subject changes. A plain "and" or "or" doesn't: "no museums or shopping" is one thought. */
function clauses(message: string): string[] {
  return message.split(/[.,;!?\n]+|\b(?:but|though|however|instead|and (?=(?:lots|plenty|some|more|maybe|definitely|i|we|let|love|also)\b))/i).filter((c) => c?.trim());
}

const PER_DAY = /\$?\s?(\d[\d,]*)(?:\s*(?:dollars|bucks|usd))?\s*(?:(?:a|per|each|\/)\s*(?:person|head)\s*)?(?:a|per|each|every|\/)\s*day\b/i;
const CAPPED = /\b(?:budget|under|below|less than|at most|max(?:imum)?|limit|cap|keep it|spend(?:ing)?|no more than|up to)\b[^$\d]{0,25}\$\s?(\d[\d,]*)/i;
/** A price for one thing isn't a daily budget. */
const ONE_THING = /\b(?:tickets?|rides?|uber|taxi|hotel|room|night|flight|airbnb|dinner|lunch|breakfast|meal|total|altogether|for the (?:trip|weekend|week)|museum|entry)\b/i;
const RIDE_CAP = /\b(?:no|under|max|limit|keep)\b.{0,20}\b(?:rides?|ubers?|taxis?|cabs?)\b.{0,20}\$\s?(\d{1,4})/i;
const PER_RIDE_CAP = /\b(?:no more than|under|max|at most|up to)\s*\$\s?(\d{1,4})\s*(?:per|an?|for an?|each|on)\s*(?:ride|uber|taxi|cab)\b/i;
/** Things people can't have. We can't check menus, so these become a reminder on food stops. */
const CANT_HAVE = /\b(?:allerg(?:ic|y) to|intolerant to|can(?:'|’)?t (?:do|have|eat)) (?:any )?(shellfish|dairy|lactose|(?:pea|tree )?nuts?|eggs?|soy|fish|sesame|gluten|wheat)\b/i;

/** "$300 for the whole weekend", "$1,200 total": one person's budget for the trip. */
const WHOLE_TRIP = /\b(?:for|on|over) (?:the|this|our|my) (?:whole |entire |full )?(?:trip|weekend|week|vacation|holiday)\b|\b(?:in )?total\b|\baltogether\b|\ball[- ]in\b/i;
/** Something with its own price, or money shared by the group, isn't what one person can spend. */
const NOT_MINE = /\b(?:tickets?|passes|pass|rides?|uber|taxi|rental|car|hotel|room|night|flights?|airbnb|dinner|lunch|breakfast|meal|museum|entry|costs?|paid|was|were|between us|split|(?:for|of) (?:all|both|the (?:two|three|four|five|six)) of us|as a group)\b/i;
const DOLLARS = /\$\s?(\d[\d,]*)/;

function budgetIn(message: string, tripDays?: number): Intent | null {
  for (const clause of message.split(/[;!?\n]+|\.(?!\d)|,(?!\d{3})/)) {
    const daily = clause.match(PER_DAY);
    const total = !daily && tripDays && WHOLE_TRIP.test(clause) && !NOT_MINE.test(clause) ? clause.match(DOLLARS) : null;
    const perDay = total ? Math.floor(Number(total[1].replace(/,/g, "")) / tripDays!) : 0;
    if (total && perDay >= 10) {
      return { category: "budget", value: perDay, label: `~$${perDay}/day per person`, sentiment: "require", confidence: 0.8, sourceQuote: clause.trim() };
    }
    const match = daily ?? (ONE_THING.test(clause) ? null : clause.match(CAPPED));
    const amount = match ? Number(match[1].replace(/,/g, "")) : 0;
    if (match && amount >= 10) {
      return { category: "budget", value: amount, label: `~$${amount}/day per person`, sentiment: "require", confidence: 0.95, sourceQuote: match[0].trim() };
    }
  }
  return null;
}

export class MockLlmProvider implements LlmProvider {
  async extractPreferences(input: { message: string; existingPreferences?: unknown[]; tripDays?: number }): Promise<ExtractedIntent> {
    const message = input.message;
    const intents = new Map<string, Intent>();
    const add = (intent: Intent) => {
      const key = `${intent.category}:${intent.value}`;
      if (!intents.has(key)) intents.set(key, intent);
    };

    for (const limit of LIMITS) {
      const match = message.match(limit.re);
      if (match) add({ category: "constraint", value: limit.value, label: limit.label, confidence: limit.confidence, sentiment: "require", sourceQuote: match[0] });
    }

    const rideCap = message.match(PER_RIDE_CAP) ?? message.match(RIDE_CAP);
    if (rideCap) add({ category: "constraint", value: `max_ride_cost_${rideCap[1]}`, label: `No rides over $${rideCap[1]}`, sentiment: "require", confidence: 0.9, sourceQuote: rideCap[0] });
    const cantHave = message.match(CANT_HAVE);
    if (cantHave) {
      const what = cantHave[1].toLowerCase();
      add({ category: "constraint", value: `no_${what.replace(" ", "_")}`, label: `No ${what}`, sentiment: "require", confidence: 0.9, sourceQuote: cantHave[0] });
    }
    const budget = budgetIn(message, input.tripDays);
    if (budget) add(budget);

    // "Is anyone vegetarian?" asks, it doesn't tell.
    const asking = /\b(?:is|are|does) (?:any|every)(?:one|body)\b/i.test(message);
    for (const part of clauses(message.replace(NOT_REALLY_NO, " "))) {
      if (INDIFFERENT.test(part)) continue;
      const clause = part.replace(LESS_WANTED, (m) => m.replace(/\b(?:than|over)\b.*/i, ""));
      for (const rule of [...INTERESTS, ...RIDES, ...DIETS]) {
        const match = clause.match(rule.re);
        if (!match || match.index === undefined) continue;
        if (rule.category === "transport" && rideCap) continue; // the cap already says it
        const { category, value, label, confidence } = rule;
        if (asking && category === "constraint") continue;
        const meatFree = /eat meat$/i.test(match[0]); // its "don't" is the point
        const refused = !meatFree && (NO.test(clause.slice(0, match.index)) || NO_AFTER.test(clause.slice(match.index + match[0].length)));
        if (!refused) {
          add({ category, value, label, confidence, sentiment: category === "constraint" ? "require" : "prefer", sourceQuote: match[0] });
        } else if (rule.no) {
          add({ ...rule.no, confidence, sentiment: "avoid", sourceQuote: clause.trim() });
        }
      }
    }

    // Easy to mishear, so these stay uncertain.
    const relaxed = message.match(/\b(?:relax(?:ed|ing)?|chill|take it easy)\b/i);
    if (relaxed) add({ category: "pace", value: "relaxed", label: "Prefers a relaxed pace", sentiment: "uncertain", confidence: 0.55, sourceQuote: relaxed[0] });
    const packed = message.match(/\bpack(?:ed)? (?:the |our )?(?:day|days|itinerary|schedule)\b|jam.?packed/i);
    if (packed) add({ category: "pace", value: "packed", label: "Prefers a packed schedule", sentiment: "uncertain", confidence: 0.55, sourceQuote: packed[0] });

    return { intents: [...intents.values()], needsClarification: false };
  }
}

export const mockLlmProvider = new MockLlmProvider();
