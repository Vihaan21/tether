/**
 * Routing provider selection — docs/SPEC.md Section 13.1. Defaults to
 * `mock` (ROUTING_PROVIDER env var, functions/src/config.ts) so the demo
 * never depends on this; `google` requires GOOGLE_MAPS_API_KEY too, and
 * even then every call is wrapped with automatic fallback to the mock
 * provider on failure (see providerResilience.ts / SPEC.md Section 25).
 */
import { config } from "../../config";
import { withProviderFallback } from "../providerResilience";
import { mockRoutingProvider } from "./mockRoutingProvider";
import { googleRoutingProvider } from "./googleRoutingProvider";
import type { RouteRequest, RouteResult, RoutingProvider } from "./routingProvider";

class ResilientRoutingProvider implements RoutingProvider {
  getTravelTime(request: RouteRequest): Promise<RouteResult> {
    return withProviderFallback<RouteResult>({
      providerName: "GoogleRoutingProvider",
      primary: () => googleRoutingProvider.getTravelTime(request),
      fallback: () => mockRoutingProvider.getTravelTime(request),
    });
  }
}

const resilientGoogleRoutingProvider = new ResilientRoutingProvider();

export function getRoutingProvider(): RoutingProvider {
  // USE_MOCK_PROVIDERS=true (the demo default) always wins, even if
  // ROUTING_PROVIDER was set to "google" — the demo must never depend on a
  // live Routes call succeeding (CLAUDE.md / SPEC.md Section 18).
  if (config.useMockProviders) return mockRoutingProvider;
  if (config.routingProvider === "google" && config.googleMapsApiKey) {
    return resilientGoogleRoutingProvider;
  }
  return mockRoutingProvider;
}
