/**
 * Idempotency-key helpers — docs/SPEC.md Section 7 (Reliability
 * requirements) and Section 12.2/12.3 (exactly one message/conflict per
 * state). Owned in practice by the `backend` subagent; scaffolded here so
 * triggers have a consistent convention from the start.
 */

/** Builds a stable idempotency key from an ordered list of string parts. */
export function buildIdempotencyKey(...parts: Array<string | number>): string {
  return parts.map(String).join(":");
}
