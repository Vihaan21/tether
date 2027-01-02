import { useState } from "react";
import { Repeat2, Trash2 } from "lucide-react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { dayDate, formatDuration, formatShortDate, formatWeekday } from "../../lib/format";
import { atTime, usuallyOpen } from "../../lib/plan";
import type { Trip, TripSuggestion } from "../../types/trip";

const LENGTHS = [30, 45, 60, 75, 90, 120, 150, 180, 240];

/** Pick a day, start time and length. Also the keyboard and small-screen route to everything dragging does. */
export function ScheduleModal({
  title,
  action,
  trip,
  days,
  initialDay,
  initialTime,
  initialMinutes,
  place,
  onRemove,
  onSwap,
  onCancel,
  onSave,
}: {
  title: string;
  action: string;
  trip: Trip;
  days: number[];
  initialDay: number;
  initialTime: string;
  /** Leave out when the length is decided later. */
  initialMinutes?: number;
  /** A place being added, so the dialog can say when it's probably shut. */
  place?: TripSuggestion;
  onRemove?: () => void;
  onSwap?: () => void;
  onCancel: () => void;
  onSave: (day: number, time: string, minutes: number) => void;
}) {
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(initialTime);
  const [minutes, setMinutes] = useState(initialMinutes ?? 60);

  const shut = place && time !== "" && !usuallyOpen(place, atTime(trip, day, time));

  return (
    <Modal open onClose={onCancel} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(day, time, minutes);
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm text-text-secondary">
            Day
            <select className="field mt-1" value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {days.map((d) => {
                const date = dayDate(trip.startDate, d);
                return (
                  <option key={d} value={d}>
                    {formatWeekday(date)}, {formatShortDate(date)}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="text-sm text-text-secondary">
            Start time
            <input type="time" required className="field mt-1" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          {initialMinutes !== undefined && (
            <label className="col-span-2 text-sm text-text-secondary">
              How long
              <select className="field mt-1" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                {[...new Set([...LENGTHS, initialMinutes])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <p role="status" className={`mt-3 text-sm ${shut ? "text-warning" : "text-text-muted"}`}>
          {shut
            ? "Places like this are usually closed then. Try another time, or check before you go."
            : "Tether checks the travel time on both sides once you save."}
        </p>
        {onSwap && (
          <button type="button" onClick={onSwap} className="-ml-2 mt-2 inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-[15px] font-semibold text-primary hover:bg-surface-hover">
            <Repeat2 size={16} aria-hidden="true" /> Find something else for this time
          </button>
        )}
        <div className="mt-5 flex items-center justify-end gap-2">
          {onRemove && (
            <Button variant="ghost" className="-ml-3 mr-auto" onClick={onRemove}>
              <Trash2 size={15} aria-hidden="true" /> Remove
            </Button>
          )}
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">{action}</Button>
        </div>
      </form>
    </Modal>
  );
}
