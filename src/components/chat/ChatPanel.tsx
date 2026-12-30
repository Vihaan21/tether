import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Check, Loader2, X } from "lucide-react";
import { Avatar } from "../ui/Avatar";
import { LogoMark } from "../ui/Logo";
import { EmptyState } from "../ui/EmptyState";
import { SkeletonList } from "../ui/Skeleton";
import { formatTime } from "../../lib/format";
import { attempt, attemptWithUndo } from "../../lib/notify";
import { confirmPreference, dismissPreference, restorePreference, sendChatMessage, setPrivacyMode } from "../../lib/actions";
import type { Trip, TripMessage, TripPreference } from "../../types/trip";

type Props = {
  trip: Trip;
  messages: TripMessage[];
  preferences: TripPreference[];
  loading: boolean;
  /** True when this is the open tab on small screens. */
  active: boolean;
  uid: string;
  userName: string;
  onShowStop: (stopId: string) => void;
};

export function ChatPanel({ trip, messages, preferences, loading, active, uid, userName, onShowStop }: Props) {
  const end = useRef<HTMLDivElement>(null);
  // The demo opens with a chat already in it; those messages have numbered ids.
  const spoken = messages.some((m) => m.senderId === uid && !/^msg-\d+$/.test(m.id));
  const listening = trip.settings.privacyMode === "chat_analysis_on";

  useEffect(() => {
    end.current?.parentElement?.scrollTo({ top: end.current.parentElement.scrollHeight });
  }, [messages.length, active]);

  return (
    <section aria-label="Group chat" className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
        <h2 className="text-base font-bold">Chat</h2>
        <button
          type="button"
          role="switch"
          aria-checked={listening}
          title={
            listening
              ? "Tether reads this chat for travel preferences only. Anyone here can turn it off."
              : "Tether is not reading this chat."
          }
          onClick={() =>
            attempt(
              setPrivacyMode(trip.id, listening ? "manual_only" : "chat_analysis_on"),
              "Couldn't change that setting. Try again.",
            )
          }
          className="flex items-center gap-2 rounded-md py-1 text-sm text-text-secondary hover:text-text-primary"
        >
          {listening ? "Tether is listening" : "Tether is not listening"}
          <span className={`flex h-[18px] w-8 items-center rounded-full p-0.5 transition-colors ${listening ? "bg-primary" : "bg-border"}`}>
            <span className={`h-3.5 w-3.5 rounded-full bg-text-primary transition-transform ${listening ? "translate-x-3.5" : ""}`} />
          </span>
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-label="Messages">
        {loading ? (
          <SkeletonList rows={4} />
        ) : messages.length === 0 ? (
          <EmptyState
            title="Start the conversation"
            description="Say what you want from this trip, the way you'd text it. Food, budget, pace, anything you can't do."
          />
        ) : (
          <ol className="flex flex-col gap-4">
            {messages.map((m) =>
              m.source === "agent" ? (
                <AgentMessage key={m.id} message={m} onShowStop={onShowStop} />
              ) : (
                <UserMessage
                  key={m.id}
                  message={m}
                  own={m.senderId === uid}
                  heard={preferences.filter((p) => p.sourceMessageId === m.id && p.status !== "dismissed")}
                  tripId={trip.id}
                  uid={uid}
                />
              ),
            )}
          </ol>
        )}
        <div ref={end} />
      </div>

      <Composer
        examples={listening && !spoken ? EXAMPLES : []}
        onSend={(text) => sendChatMessage(trip.id, { uid, name: userName, text })}
      />
    </section>
  );
}

function AgentMessage({ message, onShowStop }: { message: TripMessage; onShowStop: (id: string) => void }) {
  return (
    <li className="arrive flex gap-2.5">
      <LogoMark size={26} />
      <div className="min-w-0 border-l-2 border-primary pl-3">
        <p className="text-sm">
          <span className="font-bold text-text-primary">Tether</span>
          <span className="ml-2 text-text-muted">{formatTime(message.createdAt)}</span>
        </p>
        <p className="mt-0.5 text-[15px] text-text-primary">{message.text}</p>
        {message.relatedStopId && (
          <button
            type="button"
            onClick={() => onShowStop(message.relatedStopId!)}
            className="mt-1 text-sm font-semibold text-primary hover:text-primary-hover"
          >
            Show in plan
          </button>
        )}
      </div>
    </li>
  );
}

function UserMessage({
  message,
  own,
  heard,
  tripId,
  uid,
}: {
  message: TripMessage;
  own: boolean;
  heard: TripPreference[];
  tripId: string;
  uid: string;
}) {
  const name = message.senderName ?? "Traveler";
  return (
    <li className={`arrive flex gap-2.5 ${own ? "flex-row-reverse" : ""}`}>
      {!own && <Avatar name={name} size={26} />}
      <div className={`flex min-w-0 max-w-[86%] flex-col ${own ? "items-end" : "items-start"}`}>
        <p className="text-sm">
          <span className="font-bold text-text-primary">{own ? "You" : name}</span>
          <span className="ml-2 text-text-muted">{formatTime(message.createdAt)}</span>
        </p>
        <p
          className={`mt-1 whitespace-pre-wrap break-words rounded-2xl px-3.5 pb-1.5 pt-2 text-[15px] ${
            own ? "rounded-tr-md bg-primary text-on-primary" : "rounded-tl-md bg-surface-elevated text-text-primary"
          }`}
        >
          {message.text}
        </p>
        {message.extractedIntentStatus === "pending" && (
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-text-muted">
            <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Tether is reading this
          </p>
        )}
        {message.extractedIntentStatus === "failed" && (
          <p className="mt-1.5 text-sm text-text-muted">Tether couldn't read this one. Try rephrasing it.</p>
        )}
        {heard.length > 0 && (
          <ul aria-label="What Tether heard in this message" className={`mt-1.5 flex flex-wrap gap-1.5 ${own ? "justify-end" : ""}`}>
            {heard.map((p) => (
              <HeardChip key={p.id} preference={p} tripId={tripId} uid={uid} />
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/** A preference, shown under the words it came from. Dashed until someone confirms it. */
export function HeardChip({ preference: p, tripId, uid }: { preference: TripPreference; tripId: string; uid: string }) {
  const confirmed = p.status === "confirmed";
  const unsure = !confirmed && p.confidence != null && p.confidence < 0.8;
  return (
    <li
      className={`flex min-h-8 items-center rounded-full border text-sm ${
        confirmed ? "border-border bg-surface-elevated pl-2.5 pr-1" : "border-dashed border-primary/70 pl-2.5 pr-1"
      }`}
      title={unsure ? "Tether is not fully sure about this one" : undefined}
    >
      <span className={confirmed ? "text-text-secondary" : "text-text-primary"}>
        {p.label}
        {unsure && "?"}
      </span>
      {!confirmed && (
        <button
          type="button"
          aria-label={`Confirm ${p.label}`}
          onClick={() => attempt(confirmPreference(tripId, p.id, uid), "Couldn't save that. Try again.")}
          className="ml-1.5 flex h-6 w-6 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9 items-center justify-center rounded-full bg-primary text-on-primary hover:bg-primary-hover"
        >
          <Check size={12} strokeWidth={3} />
        </button>
      )}
      <button
        type="button"
        aria-label={`Remove ${p.label}`}
        onClick={() => attemptWithUndo(dismissPreference(tripId, p.id), `Removed "${p.label}"`, () => restorePreference(tripId, p), "Couldn't remove that. Try again.")}
        className="ml-1 flex h-6 w-6 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9 items-center justify-center rounded-full text-text-muted hover:bg-surface-hover hover:text-text-primary"
      >
        <X size={12} />
      </button>
    </li>
  );
}

/** Shown until someone writes their first message, so nobody has to guess what Tether understands. */
const EXAMPLES = ["I'm vegetarian", "Under $90 a day", "No museums", "I'd love live music"];

function Composer({ examples, onSend }: { examples: string[]; onSend: (text: string) => Promise<void> }) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);

  async function submit() {
    const draft = text.trim();
    if (!draft) return;
    setText("");
    setFailed(false);
    try {
      await onSend(draft);
    } catch {
      setText((current) => current || draft); // give it back, unless they have started another
      setFailed(true);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <div className="shrink-0 border-t border-border p-3">
      {failed && <p className="mb-2 text-sm text-danger">That didn't send. Check your connection and try again.</p>}
      {examples.length > 0 && !text && (
        <ul aria-label="Things you could say" className="mb-2 flex flex-wrap gap-1.5">
          {examples.map((example) => (
            <li key={example}>
              <button
                type="button"
                onClick={() => {
                  setText(example);
                  input.current?.focus();
                }}
                className="h-8 rounded-full border border-border px-3 text-sm text-text-secondary hover:border-text-muted/60 hover:text-text-primary"
              >
                {example}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2 rounded-xl border border-border bg-bg p-1.5 focus-within:border-primary">
        <label htmlFor="composer" className="sr-only">
          Message the group
        </label>
        <textarea
          ref={input}
          id="composer"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder="Message the group"
          className="max-h-32 min-h-[46px] flex-1 resize-none bg-transparent px-2 py-1 text-[15px] placeholder:text-text-muted focus:outline-none"
        />
        <button
          type="button"
          aria-label="Send message"
          onClick={() => void submit()}
          disabled={!text.trim()}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary hover:bg-primary-hover disabled:bg-surface-hover disabled:text-text-muted"
        >
          <ArrowUp size={18} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}
