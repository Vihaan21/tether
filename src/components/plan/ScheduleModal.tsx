import { useState } from "react";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { dayDate, formatShortDate, formatWeekday } from "../../lib/format";
import type { Trip } from "../../types/trip";

/** Pick a day and start time. Also the keyboard and small-screen route to everything dragging does. */
export function ScheduleModal({
  title,
  action,
  trip,
  days,
  initialDay,
  initialTime,
  onCancel,
  onSave,
}: {
  title: string;
  action: string;
  trip: Trip;
  days: number[];
  initialDay: number;
  initialTime: string;
  onCancel: () => void;
  onSave: (day: number, time: string) => void;
}) {
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(initialTime);

  return (
    <Modal open onClose={onCancel} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(day, time);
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
        </div>
        <p className="mt-3 text-sm text-text-muted">Tether checks the travel time on both sides once you save.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">{action}</Button>
        </div>
      </form>
    </Modal>
  );
}
