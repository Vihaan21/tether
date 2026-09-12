export function normalizeTripId(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toLowerCase();
}

export function formatTripId(id: string): string {
  return /^[a-z0-9]{6,8}$/.test(id) ? id.toUpperCase() : id;
}
