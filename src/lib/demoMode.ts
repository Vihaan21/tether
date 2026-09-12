/**
 * Demo mode helpers. See docs/SPEC.md Section 18.
 *
 * When VITE_DEMO_MODE=true, the app should be fully usable against local
 * fixtures (src/data/mockTripData.ts) even if Firebase/provider calls fail
 * or are unconfigured. Always show the "Demo data mode" badge when active
 * — never hide it.
 */
import { DEMO_TRIP_ID } from "../data/mockTripData";

export const isDemoMode = (): boolean => import.meta.env.VITE_DEMO_MODE === "true";

export const isDemoTrip = (tripId: string | undefined): boolean => tripId === DEMO_TRIP_ID;

export { DEMO_TRIP_ID };
