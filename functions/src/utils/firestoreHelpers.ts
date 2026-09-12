/**
 * Small shared Firestore helpers used across triggers — kept here rather
 * than duplicated in every trigger file.
 */
import { getFirestore, FieldValue } from "firebase-admin/firestore";

export function db() {
  return getFirestore();
}

/**
 * Writes (or overwrites) an agent message at a deterministic document id, so
 * re-running the same event never creates a duplicate message
 * (docs/SPEC.md Section 7/31 — idempotency, no duplicate agent messages).
 *
 * `textOrFactory` may be a plain string (the original/common case) or an
 * async factory function. The factory form matters for the optional Grok
 * commentary path (SPEC.md Section 12.6/16, Phase 5 stretch #3): the
 * existence check below runs *before* the factory is ever invoked, so a
 * retriggered event that already has its message posted never spends a
 * Grok call it doesn't need — directly serving the "$25 Grok budget" guard
 * in SPEC.md Section 16.
 */
export async function postAgentMessage(
  tripId: string,
  messageId: string,
  textOrFactory: string | (() => Promise<string>),
  opts: { relatedStopId?: string | null; relatedPollId?: string | null } = {},
): Promise<void> {
  const ref = db().collection(`trips/${tripId}/messages`).doc(messageId);
  // Existence check first: "exactly one message per state" (docs/SPEC.md
  // Section 12.2/31) means a message, once posted for a given deterministic
  // id, must never be rewritten (which would also bump its createdAt via
  // serverTimestamp and reorder it in the chat feed on every re-trigger).
  const existing = await ref.get();
  if (existing.exists) return;
  const text = typeof textOrFactory === "function" ? await textOrFactory() : textOrFactory;
  await ref.set({
    senderId: "thirdFriend",
    text,
    source: "agent",
    createdAt: FieldValue.serverTimestamp(),
    relatedStopId: opts.relatedStopId ?? null,
    relatedPollId: opts.relatedPollId ?? null,
    idempotencyKey: messageId,
    extractedIntentStatus: "skipped",
  });
}

/** Increments trips/{tripId}.activePlanVersion atomically and returns the new version. */
export async function bumpPlanVersion(tripId: string): Promise<number> {
  const tripRef = db().collection("trips").doc(tripId);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(tripRef);
    const current = (snap.data()?.activePlanVersion as number | undefined) ?? 1;
    const next = current + 1;
    tx.update(tripRef, { activePlanVersion: next, updatedAt: FieldValue.serverTimestamp() });
    return next;
  });
}
