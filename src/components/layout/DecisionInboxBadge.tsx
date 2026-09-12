import { Badge } from "../ui/Badge";

export function DecisionInboxBadge({ count }: { count: number }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-text-muted">Decision inbox</p>
      <div className="mt-2">
        {count === 0 ? (
          <Badge tone="success">All caught up</Badge>
        ) : (
          <Badge tone="warning">
            {count} item{count === 1 ? "" : "s"} need{count === 1 ? "s" : ""} you
          </Badge>
        )}
      </div>
    </div>
  );
}
