/**
 * Provider cache for routing results — docs/SPEC.md Section 7/13.1.
 * Keyed by origin, destination, mode, and a departure-time bucket (see
 * buildRouteCacheKey in mockRoutingProvider.ts). Server-managed only;
 * Firestore rules block all client read/write on routeCache/*.
 */
import { getFirestore } from "firebase-admin/firestore";
import type { RouteResult } from "../routing/routingProvider";

const CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour — plenty for a single demo session.

export async function getCachedRoute(cacheKey: string): Promise<RouteResult | null> {
  try {
    const snap = await getFirestore().collection("routeCache").doc(cacheKey).get();
    if (!snap.exists) return null;
    const data = snap.data() as { result: RouteResult; cachedAt: number } | undefined;
    if (!data) return null;
    if (Date.now() - data.cachedAt > CACHE_TTL_MS) return null;
    return data.result;
  } catch {
    // Cache is a pure optimization; never let a cache read failure break routing.
    return null;
  }
}

export async function setCachedRoute(cacheKey: string, result: RouteResult): Promise<void> {
  try {
    await getFirestore()
      .collection("routeCache")
      .doc(cacheKey)
      .set({ result, cachedAt: Date.now() });
  } catch {
    // Non-fatal — caching is best-effort.
  }
}
