export function normalizeTripId(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toLowerCase();
}

export function formatTripId(id: string): string {
  return /^[a-z0-9]{6,8}$/.test(id) ? id.toUpperCase() : id;
}

/** Accepts a bare code or a whole invite link. */
export function parseTripCode(raw: string): string {
  return normalizeTripId(/\/trip\/([^/?#\s]+)/.exec(raw)?.[1] ?? raw);
}
