import { useEffect, useRef } from "react";
import { ChatMessage } from "./ChatMessage";
import { ThirdFriendMessage } from "./ThirdFriendMessage";
import { EmptyState } from "../ui/EmptyState";
import { SkeletonList } from "../ui/Skeleton";
import type { TripMessage } from "../../types/trip";

export function ChatFeed({
  messages,
  loading,
  currentUid,
}: {
  messages: TripMessage[];
  loading: boolean;
  currentUid?: string;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  if (loading) {
    return (
      <div className="flex-1 overflow-y-auto p-4">
        <SkeletonList rows={4} />
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <EmptyState
          title="No messages yet"
          description="Say hello and tell the group what you're hoping for on this trip."
        />
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4">
      {messages.map((message) =>
        message.source === "agent" ? (
          <ThirdFriendMessage key={message.id} message={message} />
        ) : (
          <ChatMessage key={message.id} message={message} isOwn={message.senderId === currentUid} />
        ),
      )}
      <div ref={bottomRef} />
    </div>
  );
}
