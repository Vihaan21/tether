/**
 * Client-side re-export of the shared Tether data model.
 *
 * shared/tripTypes.ts is the single source of truth (used by both the
 * Vite client and Cloud Functions). Import from "@/types/trip" or
 * "src/types/trip" within client code; do not duplicate these types.
 */
export * from "../../shared/tripTypes";
