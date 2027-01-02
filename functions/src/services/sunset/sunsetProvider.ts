/**
 * Sunset provider interface — docs/SPEC.md Section 13.3.
 * A real provider (e.g. sunrise-sunset.org, per SPEC.md Section 6) would
 * implement this same interface; only MockSunsetProvider is implemented in
 * this pass (Phase 5 stretch item #1 is the *feature* that consumes this —
 * suggestSunsetSpot in sunsetAnalysis.ts / checkNeighborConflicts.ts — not
 * a real external sunset API, which stays out of scope for the demo per
 * CLAUDE.md's "never make the demo depend on a live external API" rule).
 */

export interface SunsetProvider {
  /** Returns the local sunset time for the given coordinates on the given
   * calendar day, or null if it can't be determined. */
  getSunset(lat: number, lng: number, date: Date, timeZone?: string): Promise<Date | null>;
}
