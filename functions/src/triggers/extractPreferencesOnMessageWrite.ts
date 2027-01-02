import { extractWithFallback } from "../services/llm/extraction";
/**
 * extractPreferencesOnMessageWrite — docs/SPEC.md Section 12.1.
 * Trigger: trips/{tripId}/messages/{messageId} onCreate.
 */
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { config } from "../config";
import { db, postAgentMessage } from "../utils/firestoreHelpers";
import { tripLength } from "../utils/dateTime";
import { extractedIntentSchema } from "../utils/validation";
import { preferencesHeardMessage } from "../services/commentary/thirdFriendMessages";
import { withOptionalGrokCommentary } from "../services/commentary/grokCommentary";
import type { TripPreference } from "../types/tripTypes";

export const extractPreferencesOnMessageWrite = onDocumentCreated(
  "trips/{tripId}/messages/{messageId}",
  async (event) => {
    const { tripId, messageId } = event.params as { tripId: string; messageId: string };
    const snap = event.data;
    if (!snap) return;
    const message = snap.data();

    // Rule: ignore agent messages.
    if (message.source === "agent") return;

    const messageRef = db().collection(`trips/${tripId}/messages`).doc(messageId);

    // Idempotency: a message is only ever processed once. If a retry
    // delivers this event again after we've already flipped the status,
    // bail immediately. (Combined with the deterministic preference/agent
    // doc ids below, a genuine duplicate delivery is still safe even if it
    // slips past this check.)
    if (message.extractedIntentStatus === "processed" || message.extractedIntentStatus === "skipped") {
      return;
    }

    // Rule: manual-only privacy mode — never auto-analyze.
    const tripSnap = await db().collection("trips").doc(tripId).get();
    const trip = tripSnap.data();
    if (!trip) {
      logger.warn("extractPreferencesOnMessageWrite: trip not found", { tripId });
      return;
    }
    if (trip.settings?.privacyMode === "manual_only") {
      await messageRef.update({ extractedIntentStatus: "skipped" });
      return;
    }

    try {
      // USE_MOCK_AI is true by default (docs/SPEC.md Section 16/26) — the
      // demo never depends on this path. When it's off *and* a
      // GROK_API_KEY is configured, try the real adapter first, but always
      // fall back to the deterministic mock extractor on any failure
      // (SPEC.md Section 25: "If Grok fails ... Use mock extractor or
      // deterministic keyword extraction") rather than failing the whole
      // message outright.
      const existingPrefsSnap = !config.useMockAi && config.grokApiKey
        ? await db().collection(`trips/${tripId}/preferences`).where("status", "!=", "dismissed").limit(20).get()
        : null;
      const raw = await extractWithFallback({
        message: message.text,
        existingPreferences: existingPrefsSnap?.docs.map((d) => ({ ...(d.data() as TripPreference), id: d.id })) ?? [],
        tripDays: tripLength(trip),
      });

      const parsed = extractedIntentSchema.safeParse(raw);

      if (!parsed.success) {
        logger.error("extractPreferencesOnMessageWrite: schema validation failed", {
          tripId,
          messageId,
          issues: parsed.error.issues,
        });
        await messageRef.update({ extractedIntentStatus: "failed" });
        return;
      }

      // Saying "great food" twice shouldn't ask for the same thing twice.
      const knownSnap = await db().collection(`trips/${tripId}/preferences`).where("status", "!=", "dismissed").get();
      const known = new Set(
        knownSnap.docs.filter((d) => d.data().sourceMessageId !== messageId).map((d) => `${d.data().category}:${d.data().value}`),
      );
      const intents = parsed.data.intents.filter((i) => !known.has(`${i.category}:${i.value}`));

      const batch = db().batch();
      intents.forEach((intent, index) => {
        // Deterministic id -> re-running this trigger for the same message
        // overwrites the same preference docs rather than duplicating them.
        const prefId = `pref-${messageId}-${index}`;
        const prefRef = db().collection(`trips/${tripId}/preferences`).doc(prefId);
        const preference: Omit<TripPreference, "id"> = {
          category: intent.category,
          value: intent.value,
          label: intent.label,
          strength: intent.sentiment === "require" ? 1 : intent.sentiment === "avoid" ? 0.8 : 0.6,
          confidence: intent.confidence,
          sourceMessageId: messageId,
          proposedBy: "thirdFriend",
          saidBy: message.senderId ?? null,
          confirmedBy: [],
          status: "suggested",
          createdAt: FieldValue.serverTimestamp() as unknown as Date,
          updatedAt: FieldValue.serverTimestamp() as unknown as Date,
        };
        batch.set(prefRef, preference, { merge: true });
      });
      batch.update(messageRef, { extractedIntentStatus: "processed" });
      await batch.commit();

      if (intents.length > 0) {
        const summaryLine = intents.map((i) => i.label.toLowerCase()).join(", ");
        const agentMessageId = `heard-${messageId}`;
        await postAgentMessage(
          tripId,
          agentMessageId,
          () =>
            withOptionalGrokCommentary({
              eventType: "preferences_heard",
              facts: { summaryLine },
              templateFallback: preferencesHeardMessage({ summaryLine, idempotencyKey: agentMessageId }),
            }),
          { relatedStopId: null, relatedPollId: null },
        );
      }
    } catch (err) {
      logger.error("extractPreferencesOnMessageWrite: extraction failed", {
        tripId,
        messageId,
        error: err instanceof Error ? err.message : String(err),
      });
      await messageRef.update({ extractedIntentStatus: "failed" }).catch(() => undefined);
    }
  },
);
