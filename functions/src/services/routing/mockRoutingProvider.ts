import type { RouteRequest, RouteResult, RoutingProvider } from "./routingProvider";
import { getCachedRoute, setCachedRoute } from "../cache/routeCache";
import { buildRouteCacheKey, estimateRoute } from "./routeModel";
export { buildRouteCacheKey } from "./routeModel";
export class MockRoutingProvider implements RoutingProvider {
  async getTravelTime(request: RouteRequest): Promise<RouteResult> {
    const key = buildRouteCacheKey(request);
    const cached = await getCachedRoute(key);
    if (cached) return cached;
    const result = estimateRoute(request);
    await setCachedRoute(key, result);
    return result;
  }
}
export const mockRoutingProvider = new MockRoutingProvider();
