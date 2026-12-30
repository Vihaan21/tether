/**
 * Third-friend message generator — docs/SPEC.md Section 12.6.
 *
 * MVP behavior: deterministic templates stored in code, chosen from a small
 * pool using a stable hash of the idempotency key (so the *same* event
 * always renders the *same* wording — no LLM, no randomness across retries).
 *
 * USE_GROK_COMMENTARY is false by default (docs/SPEC.md Section 26 Phase 5
 * #3 is stretch-only) — the optional Grok path described in Section 12.6 is
 * intentionally not implemented in this MVP pass.
 */

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function pick(variants: string[], seedKey: string): string {
  return variants[hashString(seedKey) % variants.length];
}

// ---------------------------------------------------------------------------
// 12.2 Conflict messages
// ---------------------------------------------------------------------------

export function conflictMessage(input: {
  severity: "info" | "warning" | "blocking";
  fromName: string;
  toName: string;
  travelMinutes: number;
  gapMinutes: number;
  idempotencyKey: string;
}): string {
  const { severity, fromName, toName, travelMinutes, gapMinutes, idempotencyKey } = input;

  if (gapMinutes < 0) {
    return `${fromName} is still going when ${toName} starts. They overlap by ${-gapMinutes} minutes, so one of them has to move.`;
  }
  if (severity === "info") {
    return pick(
      [
        `This leg from ${fromName} to ${toName} is technically possible, but it leaves almost no buffer. I'd give yourselves a few more minutes.`,
        `Getting from ${fromName} to ${toName} fits (~${travelMinutes} min), but the schedule is tight. A little breathing room would help.`,
      ],
      idempotencyKey,
    );
  }
  if (severity === "warning") {
    return pick(
      [
        `Quick reality check: getting from ${fromName} to ${toName} needs about ${travelMinutes} minutes, but this schedule leaves ${gapMinutes}. Worth tightening up.`,
        `Heads up, ${fromName} to ${toName} is cutting it close (${travelMinutes} min travel vs ${gapMinutes} min available). I'd move one of these a bit.`,
      ],
      idempotencyKey,
    );
  }
  return pick(
    [
      `Quick reality check: getting from ${fromName} to ${toName} needs about ${travelMinutes} minutes, but this schedule only leaves ${gapMinutes}. I'd move it later or swap the route.`,
      `That's not going to work, ${fromName} to ${toName} takes about ${travelMinutes} minutes and you've only got ${gapMinutes}. Let's fix the timing or transport.`,
    ],
    idempotencyKey,
  );
}

export function conflictResolvedMessage(input: { fromName: string; toName: string; idempotencyKey: string }): string {
  return pick(
    [
      `Good news, ${input.fromName} to ${input.toName} works now. You're back on track.`,
      `That conflict between ${input.fromName} and ${input.toName} is resolved. You're good.`,
    ],
    input.idempotencyKey,
  );
}

// ---------------------------------------------------------------------------
// 12.3 Gap-fill messages
// ---------------------------------------------------------------------------

/** "about 3 hours free", rounded down so it never promises time you don't have. */
export function freeTime(minutes: number): string {
  if (minutes < 60) return `about ${Math.floor(minutes / 5) * 5} minutes free`;
  const halves = Math.floor(minutes / 30) / 2;
  return `about ${halves === 1 ? "an hour" : `${halves} hours`} free`;
}

export function gapFillMessage(input: {
  spareMinutes: number;
  fromName: string;
  toName: string;
  placeName: string;
  detourMinutes: number;
  idempotencyKey: string;
}): string {
  const { spareMinutes, fromName, toName, placeName, detourMinutes, idempotencyKey } = input;
  const free = freeTime(spareMinutes);
  const travel = detourMinutes <= 5 ? "It's on your way." : `It adds about ${detourMinutes} minutes of travel.`;
  return pick(
    [
      `You have ${free} between ${fromName} and ${toName}. How about ${placeName}? ${travel}`,
      `There's room before ${toName}, ${free}. I'd go to ${placeName}. ${travel}`,
    ],
    idempotencyKey,
  );
}

export function recommendationAcceptedMessage(input: { placeName: string; idempotencyKey: string }): string {
  return pick(
    [
      `Added ${input.placeName} to the plan. It keeps the route within your available gap.`,
      `${input.placeName} is on the itinerary now, the timing still works with everything around it.`,
    ],
    input.idempotencyKey,
  );
}

// ---------------------------------------------------------------------------
// 12.7 / 27.1 Sunset-before-dinner suggestion (Phase 5 stretch #1)
// ---------------------------------------------------------------------------

export function sunsetSuggestionMessage(input: {
  dinnerName: string;
  placeName: string;
  minutesBeforeDinner: number;
  idempotencyKey: string;
}): string {
  const { dinnerName, placeName, minutesBeforeDinner, idempotencyKey } = input;
  return pick(
    [
      `Sunset lands about ${minutesBeforeDinner} minutes before ${dinnerName}. ${placeName} is right on the way and worth a quick look on the way over.`,
      `You'll catch sunset roughly ${minutesBeforeDinner} minutes before ${dinnerName}, ${placeName} is a short, scenic detour if you want to see it.`,
    ],
    idempotencyKey,
  );
}

// ---------------------------------------------------------------------------
// 12.1 Preference-extraction summary
// ---------------------------------------------------------------------------

export function preferencesHeardMessage(input: { summaryLine: string; idempotencyKey: string }): string {
  return pick(
    [
      `I heard: ${input.summaryLine}. Check "What Tether heard" to confirm or adjust.`,
      `Noted: ${input.summaryLine}. Let me know if I got anything wrong.`,
    ],
    input.idempotencyKey,
  );
}

// ---------------------------------------------------------------------------
// 12.4 Poll messages
// ---------------------------------------------------------------------------

export function pollCreatedMessage(input: { question: string; recommendedTitle: string; idempotencyKey: string }): string {
  return pick(
    [
      `I put together a quick poll: "${input.question}", I'd lean toward ${input.recommendedTitle}, but it's your call.`,
      `Looks like there's a real tradeoff here, so I made a poll: "${input.question}". My pick is ${input.recommendedTitle}.`,
    ],
    input.idempotencyKey,
  );
}

export function pollResolvedMessage(input: { question: string; winningTitle: string | null; idempotencyKey: string }): string {
  if (!input.winningTitle) {
    return pick(
      [
        `The group is split on "${input.question}" and it can't be resolved automatically, someone will need to make the call.`,
      ],
      input.idempotencyKey,
    );
  }
  return pick(
    [
      `The group decided: ${input.winningTitle} for "${input.question}". Updating the plan now.`,
      `"${input.question}" is settled, going with ${input.winningTitle}.`,
    ],
    input.idempotencyKey,
  );
}

export function draftedMessage(input: { days: number; stops: number; costPerPerson: number; missing: string[] }): string {
  const { days, stops, costPerPerson, missing } = input;
  const span = days === 1 ? "the day" : `${days} days`;
  const gap = missing.length ? ` I couldn't fit ${missing.slice(0, 2).map((m) => m.toLowerCase()).join(" or ")}.` : "";
  return `I drafted ${span}: ${stops} stops, about $${Math.round(costPerPerson)} each.${gap} Move, swap or remove anything.`;
}
