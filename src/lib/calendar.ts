import type { Trip, TripStop } from "../types/trip";

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
/** Clock time at the destination, tagged with its zone when known. */
const clock = (d: Date) => {
  const n = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}T${n(d.getHours())}${n(d.getMinutes())}00`;
};
const escape = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

/** Standard .ics text, readable by Google, Apple and Outlook calendars. */
export function buildCalendar(trip: Trip, stops: TripStop[]): string {
  const zone = trip.timeZone ? `;TZID=${trip.timeZone}` : "";
  const events = stops.flatMap((s) => [
    "BEGIN:VEVENT",
    `UID:${trip.id}-${s.id}@tether`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART${zone}:${clock(s.startTime)}`,
    `DTEND${zone}:${clock(s.endTime)}`,
    `SUMMARY:${escape(s.name)}`,
    `GEO:${s.lat};${s.lng}`,
    "END:VEVENT",
  ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tether//Itinerary//EN", ...events, "END:VCALENDAR", ""].join("\r\n");
}

export function downloadCalendar(trip: Trip, stops: TripStop[]): void {
  const url = URL.createObjectURL(new Blob([buildCalendar(trip, stops)], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
