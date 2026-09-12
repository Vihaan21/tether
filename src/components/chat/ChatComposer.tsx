import { useState, type KeyboardEvent } from "react";
import { Send } from "lucide-react";
import { Button } from "../ui/Button";

export function ChatComposer({
  onSend,
  disabled,
}: {
  onSend: (text: string) => void | Promise<void>;
  disabled?: boolean;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSend(trimmed);
      setText("");
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  }

  return (
    <div className="flex items-end gap-2 border-t border-border p-3">
      <label htmlFor="chat-composer" className="sr-only">
        Message the group
      </label>
      <textarea
        id="chat-composer"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        rows={1}
        placeholder="Tell the group what you want out of this trip…"
        className="max-h-32 min-h-[38px] flex-1 resize-none rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none disabled:opacity-50"
      />
      <Button
        aria-label="Send message"
        onClick={() => void submit()}
        disabled={disabled || sending || !text.trim()}
      >
        <Send size={16} />
        Send
      </Button>
    </div>
  );
}
