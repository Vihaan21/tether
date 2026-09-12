/**
 * Server-side environment/config flags — docs/SPEC.md Section 16, 30.
 *
 * All secrets (GROK_API_KEY, GOOGLE_MAPS_API_KEY, MAPBOX_SERVER_TOKEN) are
 * read only here, server-side. Never expose these to the client bundle.
 */

function boolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === "true" || raw === "1";
}

export const config = {
  demoMode: boolEnv("DEMO_MODE", true),
  useMockAi: boolEnv("USE_MOCK_AI", true),
  useGrokCommentary: boolEnv("USE_GROK_COMMENTARY", false),
  useMockProviders: boolEnv("USE_MOCK_PROVIDERS", true),
  placesProvider: process.env.PLACES_PROVIDER ?? "mock",
  routingProvider: process.env.ROUTING_PROVIDER ?? "mock",
  grokApiKey: process.env.GROK_API_KEY ?? "",
  // xAI model slugs churn fairly often (old ones redirect, per xAI's own
  // docs) — configurable so a rotation doesn't require a code change.
  // grok-4-fast is the default: cheap/fast, appropriate for a structured
  // extraction + short-commentary workload under the $25 demo budget
  // (SPEC.md Section 16).
  grokModel: process.env.GROK_MODEL ?? "grok-4-fast",
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? "",
  mapboxServerToken: process.env.MAPBOX_SERVER_TOKEN ?? "",
  // Section 12.2 default transition buffer between consecutive stops.
  defaultTransitionBufferMinutes: 10,
  // Section 12.3 minimum spare time before a gap-fill recommendation fires.
  minGapFillSpareMinutes: 45,
  // Section 12.7/27.1 (Phase 5 stretch #1) minimum spare time before dinner
  // for a sunset-spot suggestion to even be worth searching for — lower
  // than minGapFillSpareMinutes since the suggested stop is intentionally
  // brief (15-30 min, see sunsetAnalysis.ts), not a full activity slot.
  minSunsetSpareMinutes: 20,
} as const;
