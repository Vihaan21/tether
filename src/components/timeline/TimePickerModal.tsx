import { useEffect, useState } from "react";
import { Modal } from "../ui/Modal";

/**
 * Lets the member choose the start time for a stop themselves — used both
 * when dropping a nearby suggestion onto a day and when re-timing a stop
 * already on the plan. The time is never auto-picked: this is the only
 * place a start time is written from the client, and every write here
 * flows back through updateStopSchedule/addSuggestionToDay so
 * checkNeighborConflicts re-evaluates warnings against exactly what the
 * member chose.
 */
export function TimePickerModal({
  open,
  title,
  subtitle,
  defaultTime,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  defaultTime: string; // "HH:MM", 24h
  onCancel: () => void;
  onConfirm: (time: string) => void;
}) {
  const [time, setTime] = useState(defaultTime);

  useEffect(() => {
    if (open) setTime(defaultTime);
  }, [open, defaultTime]);

  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(time);
        }}
        className="flex flex-col gap-4"
      >
        {subtitle && <p className="text-xs text-text-muted">{subtitle}</p>}
        <label className="flex flex-col gap-1 text-sm text-text-secondary">
          Start time
          <input
            type="time"
            required
            autoFocus
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary [color-scheme:dark]"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-hover"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary/90"
          >
            Set time
          </button>
        </div>
      </form>
    </Modal>
  );
}
