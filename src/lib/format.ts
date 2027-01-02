export function formatCurrency(amount: number | null | undefined, currency = "USD"): string {
  if (amount === null || amount === undefined) return "Price unknown";
  if (amount === 0) return "Free";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(amount) || amount >= 20 ? 0 : 2,
  }).format(amount);
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "";
  const whole = Math.round(minutes);
  if (whole < 60) return `${whole} min`;
  const rest = whole % 60;
  return rest === 0 ? `${Math.floor(whole / 60)} hr` : `${Math.floor(whole / 60)} hr ${rest} min`;
}

const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
export const formatTime = (date: Date): string => time.format(date);

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
export function formatDateRange(start: Date, end: Date): string {
  if (start.toDateString() === end.toDateString()) return shortDate.format(start);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return `${shortDate.format(start)} to ${sameMonth ? end.getDate() : shortDate.format(end)}`;
}

export function dayDate(tripStart: Date, day: number): Date {
  const d = new Date(tripStart);
  d.setDate(d.getDate() + day - 1);
  return d;
}

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long" });
export const formatWeekday = (date: Date): string => weekday.format(date);
export const formatShortDate = (date: Date): string => shortDate.format(date);

/** Local calendar date for <input type="date">. toISOString() would shift it for anyone west of UTC in the evening. */
export function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
