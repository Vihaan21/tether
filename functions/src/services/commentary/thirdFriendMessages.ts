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
        `You can make it from ${fromName} to ${toName}, but with almost no time to spare. I'd leave a few more minutes.`,
        `Getting from ${fromName} to ${toName} takes about ${travelMinutes} minutes. It fits, but it's tight.`,
      ],
      idempotencyKey,
    );
  }
  if (severity === "warning") {
    return pick(
      [
        `Getting from ${fromName} to ${toName} takes about ${travelMinutes} minutes, and the plan leaves ${gapMinutes}. A few more minutes would help.`,
        `${fromName} to ${toName} is cutting it close: ${travelMinutes} minutes of travel, ${gapMinutes} to do it in. I'd move one of them a bit.`,
      ],
      idempotencyKey,
    );
  }
  return pick(
    [
      `Getting from ${fromName} to ${toName} takes about ${travelMinutes} minutes, but the plan only leaves ${gapMinutes}. I'd start ${toName} later.`,
      `That won't work. ${fromName} to ${toName} takes about ${travelMinutes} minutes and you only have ${gapMinutes}. Move one of them, or swap one for something closer.`,
    ],
    idempotencyKey,
  );
}

export function conflictResolvedMessage(input: { fromName: string; toName: string; idempotencyKey: string }): string {
  return pick(
    [
      `${input.fromName} to ${input.toName} works now.`,
      `Fixed. You have time to get from ${input.fromName} to ${input.toName}.`,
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
      `Added ${input.placeName} to the plan. Nothing else had to move.`,
      `${input.placeName} is in the plan, and the timing still works.`,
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
      `Sunset lands about ${minutesBeforeDinner} minutes before ${dinnerName}. ${placeName} is on the way and has the view.`,
      `You'll catch sunset roughly ${minutesBeforeDinner} minutes before ${dinnerName}. ${placeName} is a short, scenic detour if you want to see it.`,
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
      `You want different things here, so I made a poll. I'd go with ${input.recommendedTitle}, but it's your call.`,
      `You're split on this one: "${input.question}" I made a poll. My pick is ${input.recommendedTitle}.`,
    ],
    input.idempotencyKey,
  );
}

export function pollResolvedMessage(input: { question: string; winningTitle: string | null; idempotencyKey: string }): string {
  if (!input.winningTitle) {
    return pick(
      [
        `The vote is tied: "${input.question}" Somebody needs to make the call.`,
      ],
      input.idempotencyKey,
    );
  }
  return pick(
    [
      `You picked ${input.winningTitle}.`,
      `${input.winningTitle} wins the vote.`,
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
