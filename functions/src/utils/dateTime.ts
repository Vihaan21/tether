/**
 * Date/time helpers shared across server-side conflict/gap-fill logic.
 * Owned in practice by the `backend` subagent; scaffolded here for the
 * seed script and initial trigger stubs to share a single implementation.
 */

export function minutesBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / 60000;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000);
}
