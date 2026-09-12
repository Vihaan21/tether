import { FinalStopRow } from "./FinalStopRow";
import { formatDayLabel } from "../../lib/format";
import type { TripStop } from "../../types/trip";

export function DayItinerarySection({ day, stops }: { day: number; stops: TripStop[] }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-text-primary">{formatDayLabel(day)}</h3>
      <div className="flex flex-col gap-2">
        {stops.map((stop, i) => (
          <FinalStopRow key={stop.id} stop={stop} isFirst={i === 0} />
        ))}
      </div>
    </div>
  );
}
