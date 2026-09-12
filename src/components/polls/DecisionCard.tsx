import type { ReactNode } from "react";
import { Card } from "../ui/Card";

/**
 * Generic wrapper for a single-action decision surfaced to the group
 * (Section 10.5 DecisionCard). PollCard covers the voting case; this
 * wrapper is reused for non-poll decision prompts if/when they're needed.
 */
export function DecisionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <Card>
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      {description && <p className="mt-1 text-xs text-text-secondary">{description}</p>}
      {children && <div className="mt-3">{children}</div>}
    </Card>
  );
}
