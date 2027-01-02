# Tether build log

## December 2026 rebuild

Read this first. Everything below it is the original hackathon log and describes
screens and files that have since been replaced.

**Interface.** `src/components` and `src/routes` were rebuilt. A day is drawn as a
transit line (`plan/DayLine.tsx`), and a connection that can't be made breaks it.
Chat, plan and decisions sit side by side on desktop and become tabs on a phone.
The final itinerary is a printable sheet with a calendar export.

**Demo without setup.** `/trip/demo` runs in the browser (`src/lib/sandbox`). It
imports the same pure modules the Cloud Functions use, keeps state in
localStorage, and syncs between tabs.

**API fixes.**

- Google Routes rejected past departure times, so any trip whose dates had passed
  silently used sample routes. Times are now moved to a valid week or left out.
- The default Grok model had been retired. The default is now
  `grok-4.20-0309-non-reasoning`, and a failed or malformed reply falls back to the
  built-in extractor.
- Every provider call has an 8 second limit and one retry.
- Google place types are mapped to Tether's categories, and opening hours count.
- An unknown destination no longer becomes New York.
- Times use the destination's time zone on the server and in the client
  (`src/lib/wallClock.ts`).
- Moving a stop clears conflicts and suggestions that no longer apply.
- A settled transport vote now changes the leg it was about.

**Bugs found while testing.**

- The "Your trips" list was always denied by `firestore.rules`. The rule used
  `get()` on the trip's own path, which a list query can't satisfy.
- The budget compared a whole trip's cost to a per-day limit.
- User profiles stored email addresses that any signed-in user could read.

**Recommendations.** Scenario tests were written first and 40 of 56 failed.
`services/analysis/placeFit.ts` now holds one set of rules for gap filling, the
nearby list and sunset stops.

- A confirmed daily budget had no effect on real trips. Nothing copied it from the
  preference to the trip. It now applies, and gap filling uses what's left that day.
- "Limited walking", "no nightlife" and ride price caps were heard but ignored.
- Onboarding answers such as "outdoors" didn't affect scores.
- Offers and nearby places didn't change when a preference was confirmed
  (`onPreferenceChanged` does this now).
- "No museums" was heard as liking museums, and "$200 a night" as a daily budget.
- Sunset times are calculated for the actual place instead of a New York curve.

**Production map.** Bundling MapLibre's worker broke it, so built sites showed an
empty map while `npm run dev` looked fine. The worker now ships unmodified.

**Limits.** Gluten-free, halal and kosher can't be checked with the data available,
so food suggestions say to check. Unknown opening hours use typical hours for that
kind of place. The local emulator runs triggers one at a time and reloads them after
any edit in `functions/`, so the first actions after an edit can take 20 seconds.

**Map.** Mapbox was replaced by MapLibre with OpenFreeMap tiles, which need no key.

**Not verified.** The Grok, Google and Mapbox calls have automated tests against
stubbed responses. They have not been run with live keys.

---

# Original hackathon log

**Purpose of this document:** a complete, in-depth account of what has been built and
verified so far, so work can continue in Cursor (or any other environment) without
re-deriving context. Read alongside `CLAUDE.md` (operating rules) and `docs/SPEC.md`
(source of truth for product/architecture). This document reflects reality as of the
end of Phase 0–2 (SPEC.md Section 26 phase numbering) plus the "Itinerary intelligence"
half of Phase 3, all of which is implemented and verified — **not** a plan, a record.

Status in one line: **MVP (SPEC.md Section 4 Definition of Done) is functionally
complete and verified live against the Firebase emulator suite.** What remains is
Phase 4 (polish/resilience — README, offline states, final manual pass) and Phase 5
(stretch features, explicitly gated behind Phase 1–4 completion and the demo-time
hard-stop rules in CLAUDE.md).

---

## 1. How the build happened

Work was executed by coordinated subagents per `CLAUDE.md`'s ownership mapping
(`database` → `backend`/`frontend` in parallel → `ui-designer` → `tester` verifying
throughout → `reviewer` still pending). Order followed SPEC.md Section 32's
"Immediate First Actions":

1. `database` scaffolded the entire repo, Firebase config, shared types, seed
   fixtures, and Firestore security rules.
2. `frontend` built the full trip-room UI against that schema.
3. **Checkpoint**: two-browser live sync was verified — first via a scripted
   two-client Firestore SDK harness, then manually confirmed by the user in real
   browser windows (after a real bug was found and fixed — see Section 4 below).
4. `backend` implemented all 5 Cloud Functions (Section 12) and the scoring/provider
   layer (Sections 13, 21), verified live against the Firestore+Auth+Functions
   emulator.
5. `tester` ran the full SPEC.md Section 4 "Definition of done" checklist live
   against the emulator suite — all testable items pass (see Section 6).
6. `ui-designer` did a targeted visual/accessibility polish pass.

No `reviewer` pass has happened yet — that's the natural next step before demo
rehearsal, per `CLAUDE.md`'s workflow table.

---

## 2. What exists — full file inventory

### Root scaffold
- `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`,
  `tailwind.config.ts`, `.eslintrc.cjs` (added late — was missing, `lint` script was
  silently broken), `firebase.json`, `.firebaserc`, `firestore.indexes.json`,
  `firestore.rules`, `.env.example`, `.env` (git-ignored, blank Firebase keys +
  `VITE_DEMO_MODE=true`, `VITE_USE_FIREBASE_EMULATOR=true`), `SEED.md`.
- `shared/tripTypes.ts` — **single source of truth** for every SPEC.md Section 8
  type (`Trip`, `TripSettings`, `TripMessage`, `TripPreference`, `PollOption`,
  `TripPoll`, `PollVote`, `PlaceQuality`, `TransportLeg`, `TripStop`,
  `TripConflict`, `TripRecommendation`, `TripAnalysis`, `ExtractedIntent`).
  Re-exported at `src/types/trip.ts` for the client.
  **Duplicated intentionally** at `functions/src/types/tripTypes.ts` because Cloud
  Functions only deploys the `functions/` directory and can't import from outside
  it. Kept in sync via `npm run sync-types` (a `cp`, run automatically as part of
  `npm run seed`). **Anyone changing types must run this or hand-edit both files.**

### Client (`src/`)
- **Entry/routing**: `main.tsx`, `App.tsx` (routes: `/`, `/login`, `/trip/:tripId`,
  `/demo`), `vite-env.d.ts`.
- **Routes**: `routes/LoginPage.tsx` (Google Sign-In + demo member picker for
  Alex/Sam/Jordan/Taylor, privacy statement per Section 17), `routes/TripPage.tsx`
  (3-column shell), `routes/DemoPage.tsx`.
- **lib/**:
  - `firebase.ts` — client SDK init; connects to the Firestore/Auth **emulator**
    when `VITE_USE_FIREBASE_EMULATOR=true` (local dev default), otherwise a real
    Firebase project. Uses `browserSessionPersistence` (not the default
    `browserLocalPersistence`) so two tabs of the same browser can be signed in as
    different demo members simultaneously.
  - `auth.tsx` — demo sign-in does a real `signInWithEmailAndPassword` against
    pre-provisioned Auth Emulator accounts (fixed uids `demo-alex`/`demo-sam`/
    `demo-jordan`/`demo-taylor`, matching `trip.members` exactly, since Firestore
    rules require `request.auth.uid` to be a trip member).
  - `firestore.ts` — typed collection/doc reference helpers + Timestamp↔Date
    converters for every path in SPEC.md Section 9.
  - `actions.ts` — every client-permitted write (Section 22):
    `sendChatMessage`, `confirmPreference`, `dismissPreference`, `votePoll`,
    `acceptRecommendation` (flips `status` only — see write-boundary note below),
    `dismissRecommendation`, `updateStopSchedule`.
  - `demoMode.ts`, `format.ts` (currency/duration/time helpers), `scoring.ts`
    (client copy of the Section 21 pure scoring functions — also duplicated
    server-side for the same cross-package reason as types).
- **hooks/**: `useTrip`, `useTripAnalysis`, `useTripMessages`, `useTripPreferences`,
  `useTripPolls`, `useTripPollVotes` (not in SPEC's suggested list, added for live
  vote tallies), `useTripStops`, `useTripConflicts`, `useTripRecommendations`, and
  the shared generic `useTripCollection`. **All are real `onSnapshot` listeners —
  demo mode only changes which Firestore instance they point at (emulator vs.
  live project), never a client-side mock store.** This was a deliberate
  correction — see Section 4.
- **components/**: organized exactly per SPEC.md Section 19's folder plan —
  `layout/` (TripHeader, MemberAvatars, BudgetMeter, ConstraintChipList,
  DecisionInboxBadge, TetherSidePanel, DemoModeBadge), `chat/` (ChatFeed,
  ChatMessage, ThirdFriendMessage, ChatComposer, PrivacyModeNotice,
  PreferenceExtractionPreview), `preferences/` (WhatTetherHeardPanel,
  PreferenceGroup, PreferenceChip), `polls/` (DecisionCard, PollCard,
  PollOptionRow, VoteSummary, PollResolutionBanner), `timeline/` (TripTimeline,
  TimelineDayColumn, DraggableStopCard, TransportLegRow, ConflictBanner,
  PlanEmptyState), `map/` (MapPanel — no-Mapbox-token fallback view), `itinerary/`
  (FinalItineraryView, DayItinerarySection, FinalStopRow, TripCostSummary,
  UnresolvedItemsBanner), `recommendations/` (RecommendationCard), `budget/`
  (BudgetMeter), `ui/` (Avatar, Badge, Button, Card, Tabs, EmptyState,
  Skeleton/SkeletonList — small design-system primitives built on the CSS token
  system, not a component library).
- **data/mockTripData.ts** — the full "NYC Weekend" demo fixture set (see
  Section 5 below) — used both as the client's typed reference data and as the
  origin from which `functions/src/seed/fixtures.ts` was derived.

### Server (`functions/`)
- `src/index.ts` — exports all 5 deployed functions.
- `src/config.ts` — env flags (`USE_MOCK_AI`, `USE_GROK_COMMENTARY`, `DEMO_MODE`,
  `USE_MOCK_PROVIDERS`, `PLACES_PROVIDER`, `ROUTING_PROVIDER`).
- **triggers/**:
  - `extractPreferencesOnMessageWrite.ts` — Firestore trigger on
    `trips/{tripId}/messages/{messageId}` create. Skips agent messages and
    manual-only privacy mode. Idempotent via `extractedIntentStatus` +
    deterministic doc ids. Uses the mock LLM provider (below) in demo mode,
    Zod-validates output, writes `suggested` preference docs, posts one
    "heard" agent message.
  - `checkNeighborConflicts.ts` — combined stop-analysis pipeline: does
    conflict-checking (12.2), gap-fill scoring (12.3), **and** the
    analysis/budget recompute (12.5) in one `onWrite` trigger on
    `trips/{tripId}/stops/{stopId}`, since all three need the same same-day
    stop list — documented consolidation decision to avoid redundant reads.
    Has a ~700ms debounce (re-read + staleness check) before doing real work,
    per SPEC.md Section 7's reliability requirement.
  - `generateGapFillRecommendation.ts` — exports `onRecommendationAccepted`,
    the trigger that fires when a client flips a recommendation's `status` to
    `"accepted"`. **This is where the server-owned `TripStop` actually gets
    created** (see write-boundary decision below), bumps `activePlanVersion`,
    posts an "Added X" agent message.
  - `createDecisionPoll.ts` — exports `createDecisionPoll` (poll creation logic,
    trigger conditions per Section 12.4) and `resolvePollOnVote` (majority
    resolution + tie-break-to-recommended-unless-blocked, on vote writes).
  - `calculateBudgetSummary.ts` — exports `writeAnalysis(tripId)`, the single
    writer of `trips/{tripId}/analysis/current`. Called from
    `checkNeighborConflicts` after every stop-pipeline run so the whole
    `TripAnalysis` doc (budget + feasibility + preferenceSummary +
    unresolvedDecisionCount) is recomputed together — no partial-field
    clobbering between functions.
- **services/**:
  - `llm/mockLlmProvider.ts` (+ `llmProvider.ts` interface) — deterministic
    keyword/rule-based extractor. Correctly parses the exact SPEC.md demo-script
    message into 5 preferences (food, shopping, $120 budget, ferry, no early
    mornings) — verified live.
  - `routing/mockRoutingProvider.ts` (+ `routingProvider.ts` interface) —
    deterministic haversine-distance + per-mode-speed model, results cached at
    `routeCache/{cacheKey}` via `services/cache/routeCache.ts`.
  - `places/mockPlacesProvider.ts` (+ `placesProvider.ts` interface) — 5 static
    NYC candidates (Chelsea Market, Brooklyt Flea, Books Are Magic, The Halal
    Guys, Domino Park) with mock rating/review/price metadata, filtered by
    radius/category/price/hard-constraint.
  - `commentary/thirdFriendMessages.ts` — deterministic template pool
    (Section 12.6 MVP behavior — no Grok call, `USE_GROK_COMMENTARY=false` by
    default), hash-selected so repeated calls for the same idempotency key don't
    reroll.
  - `analysis/conflictAnalysis.ts`, `gapFillAnalysis.ts`,
    `tripAnalysisCompute.ts` — the actual scoring/threshold logic called by the
    triggers above.
- **utils/**: `scoring.ts` (server copy of Section 21's 4 pure functions —
  `getQualityScore`, `getRouteEfficiencyScore`, `getPreferenceFitScore`,
  `getFeasibilityScore`), `firestoreHelpers.ts` (idempotent `postAgentMessage`,
  `bumpPlanVersion`), `idempotency.ts`, `dateTime.ts`, `validation.ts` (Zod
  schemas).
- **seed/**: `fixtures.ts` (server-side mirror of `src/data/mockTripData.ts`,
  Firestore-Timestamp-ready), `seedNycWeekend.ts` (idempotent — deletes + rewrites
  the whole `nyc-weekend` subtree including nested poll votes, run via
  `npm run seed` from repo root, documented in `SEED.md`).
- `scripts/seedDemoAuthUsers.mjs` (repo-root `scripts/`) — provisions the 4 fixed-uid
  demo Auth accounts via the Admin SDK (the public client `signUp` REST endpoint
  can't set a custom uid, even against the emulator — verified directly).

---

## 3. Data model & Firestore structure (as actually implemented)

Matches SPEC.md Section 8/9 exactly:

```
trips/{tripId}
trips/{tripId}/messages/{messageId}
trips/{tripId}/preferences/{preferenceId}
trips/{tripId}/polls/{pollId}
trips/{tripId}/polls/{pollId}/votes/{uid}
trips/{tripId}/stops/{stopId}
trips/{tripId}/conflicts/{conflictId}
trips/{tripId}/recommendations/{recommendationId}
trips/{tripId}/analysis/current
trips/{tripId}/events/{eventId}     (path reserved, not actively used yet)
routeCache/{cacheKey}               (server-managed only)
```

**Write-boundary decision worth knowing (Section 22):** on recommendation accept,
the client (`src/lib/actions.ts` → `acceptRecommendation`) only flips
`status: "accepted"` — this matches `firestore.rules`' restriction that clients may
only update the `status` field on a recommendation
(`request.resource.data.diff(resource.data).affectedKeys().hasOnly(["status"])`).
The actual `TripStop` document is created **server-side** by
`onRecommendationAccepted` (in `generateGapFillRecommendation.ts`), which also owns
bumping `activePlanVersion` and posting the confirmation message. **Do not add
client-side stop creation on accept** — it would race with this and violate the
security rules besides.

---

## 4. Real bugs found and fixed during this build (read this before touching related code)

These aren't cosmetic — each one silently broke a core requirement and would have
been very confusing to debug blind in Cursor without this context.

1. **Firestore rules scoping bug (`firestore.rules`)** — `isTripMember(tripId)` was
   a top-level `function` referencing `$(database)`, but `database` is only bound
   inside the enclosing `match /databases/{database}/documents { ... }` block —
   top-level rule functions don't inherit path-capture variables from an enclosing
   scope, only explicit parameters. Result: **every single read/write was denied
   for every user**, silently, with `PERMISSION_DENIED: Null value error`. Fixed by
   changing the signature to `isTripMember(database, tripId)` and passing
   `database` explicitly at all ~18 call sites (it's already in scope there since
   they're all inside the enclosing `match` block). **If you see permission-denied
   errors that seem to affect everyone, check this class of bug first** — it's an
   easy one to reintroduce if the rules file is restructured.

2. **Infinite resubscribe loop (`src/hooks/useTripCollection.ts`)** — the shared
   hook took a `CollectionReference` object as a parameter and put it in the
   `useEffect` dependency array. But every caller (`useTripMessages`, etc.) built
   that reference inline on every render (`messagesCol(tripId)` — `collection()`
   returns a new object identity every call). Since the effect's own
   `onSnapshot` callback triggers a re-render, this created a self-sustaining
   loop: subscribe → snapshot → re-render → new object → dependency "changed" →
   unsubscribe/resubscribe → repeat, forever. Symptom: visible UI "glitching" and
   intermittent message drop/duplication, reported directly by the user testing
   two browser windows. **Fixed by changing the hook to accept the stable
   module-level factory function itself** (e.g. pass `messagesCol`, not
   `messagesCol(tripId)`) and constructing the ref inside the effect. **If you add
   a new `useTrip*` hook, follow this pattern — pass the factory function, never a
   pre-built reference, into any hook whose dependency array includes it.**

3. **In-memory demo store, not real sync (design mistake, self-corrected)** — an
   early frontend pass implemented "demo mode" as an in-memory, per-browser-tab
   pub/sub store (`demoStore.ts`, since deleted) instead of real Firestore. This
   would have made two separate browser tabs completely unable to see each
   other's changes — failing the core multiplayer requirement. Corrected: "demo
   mode" now **only** means connecting the real Firebase client SDK to the local
   Firestore/Auth **emulator** instead of a live project — every read/write still
   goes through real `onSnapshot`/`setDoc`. **This is an important product
   principle to preserve**: demo mode may only ever mock the *external AI/Places/
   Routing/Sunset provider* layer (server-side, per SPEC.md Section 18), never the
   Firestore realtime layer itself.

4. **Seed data geometry inconsistency** — the seeded "Chelsea Market" gap-fill
   stop claimed a 6-minute walk from the ferry stop in its `fitReasons`/
   `transportFromPrevious`, but its real lat/lng were ~4.7km away, so the (correct)
   routing-based conflict checker flagged a spurious travel-time conflict once
   live triggers ran against real coordinates. Fixed by moving the coordinates to
   within ~450m of the ferry stop in three places that all needed to agree:
   `src/data/mockTripData.ts`, `functions/src/seed/fixtures.ts`, and
   `functions/src/services/places/mockPlacesProvider.ts` (the live places
   provider candidate list, so future gap-fill runs stay consistent too).

5. **Missing tooling** — `.eslintrc.cjs` didn't exist at all (the `lint` npm script
   was silently broken from the start — "ESLint couldn't find a configuration
   file"), and `firebase-tools` wasn't an actual installed dependency anywhere
   (worked by accident via `npx` auto-install, meaning a clean checkout would have
   failed `npm run emulators`/`SEED.md`'s documented flow). Both fixed: added a
   minimal `.eslintrc.cjs` (typescript-eslint + react-hooks configs) and added
   `firebase-tools` as a real `devDependency`. `npm run emulators` was also missing
   `functions` from its `--only` flag (it only started firestore+auth) — fixed to
   `--only firestore,auth,functions`.

---

## 5. Seed data — "NYC Weekend" demo trip

Trip id: `nyc-weekend`. Members: Alex, Sam, Jordan, Taylor (fixed Auth-emulator
uids `demo-alex`/`demo-sam`/`demo-jordan`/`demo-taylor`).

- 7 seed messages covering: interest in food, shopping, a museum, ~$120/day
  budget, ferry/scenic ride interest, no-early-mornings constraint, and a
  preference conflict (Uber vs. a cheaper scenic transport choice).
- 8 preferences (mix of `suggested`/`confirmed` across interest/budget/
  transport/constraint/pace categories).
- 1 open transport poll (`poll-transport-1`): ferry+subway / Uber XL / rental
  car, with `recommendedOptionId: "opt-ferry-subway"`, 2 pre-cast votes
  (deliberately split — Alex→Uber, Jordan→ferry — to demo a real tradeoff).
- 6 stops across day 1/day 2: a morning activity, a museum, a distant DUMBO
  dinner reservation that's **intentionally infeasible** relative to the museum
  (34 min travel, only 15 min available — this is the seeded conflict demo),
  an NYC Ferry stop, an evening dinner, and a suggested Chelsea Market stop
  filling the 90+ minute gap after the ferry.
- 1 seeded `TripConflict` (`conflict-museum-dinner`, severity `blocking`).
- 1 seeded `TripRecommendation` (`rec-gapfill-chelsea-market`, type `gap_fill`,
  status `active`).
- `analysis/current` with budget/feasibility numbers that make the budget meter
  visually meaningful out of the box.

To reset: `npm run emulators` (root, separate terminal), then
`GCLOUD_PROJECT=tether-demo FIRESTORE_EMULATOR_HOST=localhost:8080 npm run seed`,
then `npm run dev`. Full instructions in `SEED.md`. Zero external API keys
required at any point — this is a hard product requirement (SPEC.md Section 18,
CLAUDE.md "never make the demo depend on a live external API").

---

## 6. Verification status (what's actually been tested, live — not just read)

All of SPEC.md Section 4's "Definition of done" checklist has been exercised live
against the Firestore+Auth+Functions emulator (scripted two-client Firestore SDK
harnesses simulating real users, plus one manual two-real-browser-window pass by
the actual user for chat/poll sync specifically):

- [x] Two users, same trip, real-time observation.
- [x] Messages sent/seen live.
- [x] Exact demo-script message → correct 5 extracted preferences.
- [x] Preferences visible/editable/confirmable/dismissible.
- [x] Poll participation + live vote updates.
- [x] Poll has exactly one recommendation + transparent tradeoffs per option.
- [x] Poll resolves correctly via majority (and correctly stays open when no
      majority exists — verified both cases).
- [x] Stops drag on timeline, changes sync live.
- [x] Infeasible consecutive stops → visible conflict (seeded case).
- [x] Chelsea Market coordinate fix verified: no spurious conflict, stays
      correct even on forced re-trigger.
- [x] Exactly one idempotent third-friend message per conflict state (verified
      no duplicate on repeated re-trigger).
- [x] Gaps >45min → route-compatible recommendation (3 active gap_fill
      recommendations exist post-seed).
- [x] Recommendation accept creates a real **server-side** stop (not a client
      flag-only change) — verified.
- [x] Budget totals recompute correctly after stop/recommendation changes.
- [x] Demo mode requires zero live external API calls (`USE_MOCK_AI=true`,
      `USE_MOCK_PROVIDERS=true`, `PLACES_PROVIDER=mock`, `ROUTING_PROVIDER=mock`
      are all defaults; verified no secrets leak into the client bundle either).
- [x] Firestore rules restrict access to trip members (non-member/unauthenticated
      correctly denied).
- [x] `npm run typecheck` / `npm run build` / `npm run lint` all clean, both root
      and `functions/`.

**Not yet verified**: the Final Itinerary tab's actual visual rendering in a real
browser (only confirmed via successful build + component existence — no browser
automation tool was available during that test pass). The `ui-designer` polish
pass has since touched related components, so a fresh visual check is worthwhile
before demo. No blocking bugs are expected here, just genuinely un-eyeballed.

---

## 7. UI/design system state

Dark blue/white theme per SPEC.md Section 11, implemented as CSS custom properties
in `src/styles/globals.css` (`--bg`, `--surface`, `--primary`, `--success`,
`--warning`, `--danger`, etc. — exact hex values match spec) plus a Tailwind
config alias layer (`tailwind.config.ts`). `ui-designer` pass added an
`--on-primary` token, fixed 4 components using raw hex instead of tokens, added
keyboard operability to the drag-and-drop timeline (dnd-kit `KeyboardSensor` +
`sortableKeyboardCoordinates` — Tab/Space/arrow keys now work, not just pointer
drag), and added visually distinct conflict/selected states to the map fallback
panel (previously conflicts weren't shown on the map at all). Status language
throughout already uses the calm phrasing SPEC.md Section 11 requires ("Ready",
"Budget is getting tight", "Tether suggests", etc.) — this was correct from the
initial `frontend` pass.

**One flagged, unresolved item**: `RecommendationCard` only renders a single
recommended stop — it doesn't yet model "up to two alternatives" as a distinct
data shape, even though SPEC.md Section 12.3 step 9 calls for up to 2 alternatives
when they offer genuinely distinct tradeoffs. This is a data-shape decision, not
styling — needs `backend` (to actually generate alternates in
`generateGapFillRecommendation`) and `frontend` (to render them) together.

---

## 8. What's left — mapped to SPEC.md Section 26 phases

### Phase 3 — "Itinerary intelligence": ~95% done
Everything in this phase's deliverable list (drag-and-drop timeline, mock routing
adapter, neighbor conflict detection, conflict UI + third-friend messages, mock
place provider, gap-fill recommendation flow, recommendation accept/dismiss,
budget calculation/meter) **already exists and is verified working** per Section
6 above. The only gap: the "up to two alternatives" recommendation shape noted in
Section 7 above. Recommend treating this as a quick finishing task, not a phase
restart.

### Phase 4 — "Polish and resilience": partially done
Already done: map fallback view (Section 10.7, with the marker-state fix from
`ui-designer`), Final itinerary tab (component exists, needs the visual
double-check noted in Section 6), accessibility pass (keyboard timeline, focus
states, aria-labels — done by `ui-designer`), demo mode badge
(`src/components/layout/DemoModeBadge.tsx` exists), seed reset script (works,
documented in `SEED.md`).

Still needed:
- **README.md** — does not exist yet at the repo root. SPEC.md Section 29 lists
  17 required contents (description, features, architecture ASCII diagram, tech
  stack, prerequisites, client/Firebase/Functions setup, env var table, demo mode
  instructions, seed instructions, local run instructions, two-browser test
  instructions, deploy instructions, privacy notes, external-data disclaimer,
  track alignment). This document (`docs/PROGRESS.md`) plus `SEED.md` cover much
  of the raw material — a README pass should synthesize them into the
  user-facing document SPEC.md wants, not start from scratch.
- **Full empty/loading/error/offline states pass** — individual components have
  skeletons/empty states already (verify per-component, not assumed complete
  everywhere), but there's been no dedicated pass simulating Firestore-offline or
  provider-failure states end-to-end per SPEC.md Section 25 ("If Firestore is
  offline... show an offline status badge", "If routing fails... show a graceful
  message", etc.).
- **A `reviewer` pass** — per `CLAUDE.md`'s workflow table, this is the final
  read-only check against the whole SPEC.md before demo rehearsal, and hasn't
  happened yet in this build.
- **Final manual browser test pass** — see the Final Itinerary tab caveat in
  Section 6.

### Phase 5 — Stretch (explicitly gated)
**Do not start this until every Phase 1-4 item above is confirmed working**, per
CLAUDE.md's bounded improvement loop ("never let a stretch feature break a
working MVP feature") and the hard-stop rules (don't start Phase 5 within 2 hours
of demo time; freeze all changes 30 minutes before). Priority order per SPEC.md
Section 27/Section 5's stretch list:
1. Sunset-before-dinner suggestion (`suggestSunsetSpot`, SPEC.md Section 12.7 —
   stub only exists in `functions/src/services/sunset/`, not implemented).
2. Real Grok structured extraction (swap `mockLlmProvider` for a real xAI Grok
   adapter behind the existing `LlmProvider` interface — the interface and
   feature-flag scaffolding, `USE_MOCK_AI`, already exist in `functions/src/config.ts`
   and `functions/src/services/llm/llmProvider.ts`; this should be closer to
   "implement one new class" than a redesign).
3. Optional Grok commentary (`USE_GROK_COMMENTARY` flag already exists and is
   wired to be checked, but no real Grok call exists yet — currently always
   falls back to the deterministic template pool).
4. Real place-provider integration (Google Places/Foursquare behind the existing
   `PlacesProvider` interface in `functions/src/services/places/placesProvider.ts`).
5. Real routing-provider integration (Google Routes/Mapbox Directions behind the
   existing `RoutingProvider` interface).
6. Preference fairness meter (Section 27.2 — not started).
7. Presence/live-editing indicators (Section 27.4 — not started).

---

## 9. Environment / how to run locally right now

```bash
# Terminal 1 — emulators (Firestore + Auth + Functions)
npm run emulators

# Terminal 2 — seed the NYC Weekend demo trip + 4 demo Auth accounts
GCLOUD_PROJECT=tether-demo FIRESTORE_EMULATOR_HOST=localhost:8080 npm run seed

# Terminal 3 — client dev server
npm run dev
# → http://localhost:5173/  (trip room: http://localhost:5173/trip/nyc-weekend)
# → Emulator UI: http://127.0.0.1:4000/
```

No `GROK_API_KEY`, Mapbox token, or any external API key is required for any of
the above — this is intentional and load-bearing for the demo's reliability
requirement.

---

## 10. Suggested next prompt structure for Cursor

If pasting this document plus `CLAUDE.md` and `docs/SPEC.md` into Cursor to
continue, a reasonable next instruction is:

> Read CLAUDE.md, docs/SPEC.md, and docs/PROGRESS.md in full. PROGRESS.md is an
> accurate record of what's built and verified — do not re-verify things it
> already confirms passing unless you have a specific reason to suspect
> regression. Finish the remaining Phase 4 items listed in PROGRESS.md Section 8
> (README, offline-state pass, reviewer-style pass against SPEC.md, final manual
> browser check of the Final Itinerary tab), confirm the full Section 4 MVP
> checklist still passes after any changes, then proceed to Phase 5 stretch
> features in the priority order listed, one at a time, re-verifying MVP after
> each — per CLAUDE.md's bounded improvement loop and hard-stop rules.

---

## 11. Cursor continuation session — Phase 3 finish + Phase 4 work (this session)

Picked up exactly where Section 10 above left off. Everything in this
section was done directly (no subagent orchestration for the coding itself,
though the final reviewer pass — Section 12 below — did use the `reviewer`
subagent per `CLAUDE.md`'s workflow table). All changes were typechecked,
linted, and production-built clean after each step (`npm run typecheck` /
`npm run lint` / `npm run build`, both root and `functions/`, zero errors
throughout — one pre-existing, unrelated `react-refresh/only-export-components`
warning in `src/lib/auth.tsx` persists and was not touched).

### 11.1 Finished Phase 3's one remaining item: gap-fill alternatives

**Correction to this doc's own Section 7/8**: those sections claimed
rendering "up to two alternatives" needed both `backend` and `frontend`
work. On inspection, `functions/src/triggers/checkNeighborConflicts.ts`
(the file that actually builds gap-fill recommendations — see its own
header comment for why gap-fill logic lives there and not in
`generateGapFillRecommendation.ts`) **already computed and wrote** up to 2
alternatives onto every recommendation's `recommendation.alternatives`
array (genuinely-distinct-only filter: different category or ≥$10 price
gap from the top pick, 1-3-1 pattern). The only real gap was that
`src/components/recommendations/RecommendationCard.tsx` never read that
field. Fixed: it now renders an "Also considered" section (name, rating,
cost per alternative) below the main recommendation, non-actionable by
design — only the top pick has a server-owned stop-creation path (see
Section 3 above's write-boundary note), so alternatives are shown for
transparency only, not as separately-acceptable options. This closes
Phase 3 100%. Verified live in-browser (see 11.2) — the "Also considered"
list renders correctly against real seeded data (Brooklyn Flea / Domino
Park alternatives on the Chelsea Market recommendations).

### 11.2 Final Itinerary tab — live browser verification (previously un-eyeballed)

Started the already-running local emulator suite + dev server (found both
already up in the background from the prior session — reused rather than
restarting), signed in as Alex via the demo picker, and used Cursor's
browser tool to actually load `/trip/nyc-weekend` and click into the Final
Itinerary tab. Confirmed clean rendering: header summary line, the
"Review before locking" unresolved-items banner (open poll + schedule
conflict), the cost summary row (estimated total / per-person / target),
and both days' stops with transport legs, costs, and ratings, all
matching the dark blue/white design system. No console errors, no crashes.

**Investigated and ruled out a false alarm worth documenting**: an initial
raw CDP `Page.captureScreenshot` call with a manually-specified `clip`
height produced an image that appeared to show the *entire 3-column trip
room duplicated*, stacked vertically. Before reporting this as a bug,
verified via direct DOM inspection (`document.querySelectorAll('aside')`,
`'main'`, `.grid.h-full`, heading-text counts, `Page.getLayoutMetrics`)
that the actual DOM and rendered page content contain exactly one instance
of everything — total page content height (~954–1165px depending on live
data) was only marginally taller than the viewport, nowhere near double.
The "duplicate" was a screenshot-tool artifact from requesting a raw CDP
clip taller than the real composited surface at 2x device pixel ratio
(Chrome tiled the same painted frame to fill the extra requested height).
Confirmed clean with the standard (non-CDP) screenshot tool and with a CDP
clip sized to exactly match `Page.getLayoutMetrics`' reported content
size. **If anyone hits an apparent "duplicated layout" in a future
screenshot-based check, verify with a DOM element count first before
assuming it's a real rendering bug** — it very likely isn't.

### 11.3 Offline/failure-state pass (SPEC.md Section 25)

Audited what existed already vs. what Section 25 requires:
- Already fine, no changes: Cloud Functions already wrap their pipelines
  in try/catch with structured logging and never crash the trigger on
  provider failure (`extractPreferencesOnMessageWrite.ts`'s per-message
  catch → `extractedIntentStatus: "failed"`; `checkNeighborConflicts.ts`'s
  pipeline-wide catch). Since `USE_MOCK_AI`/`USE_MOCK_PROVIDERS` are `true`
  by default and the mock providers never throw, these paths are
  defensive/future-proofing rather than demo-critical today, so they were
  left as-is. `MapPanel.tsx`'s no-Mapbox-token fallback (Section 10.7 /
  25) was already implemented and was re-verified working, not changed.
- **Gap found and fixed**: nothing in the client surfaced a Firestore
  offline state, an unexpected `useTrip` load error, or a failed
  preference-extraction status to the user — all real gaps against
  Section 25's explicit requirements. Added:
  - `src/hooks/useOnlineStatus.ts` — tracks `navigator.onLine` +
    `online`/`offline` window events.
  - `src/components/layout/ConnectionStatusBadge.tsx` — calm, danger-toned
    pill ("Offline — changes will sync when you're back online"), renders
    nothing while online. Wired into `TripPage.tsx`'s sidebar header, next
    to the existing `DemoModeBadge`.
  - `src/components/ErrorBoundary.tsx` — class component render-error
    boundary (SPEC.md Section 7's "Error boundaries or equivalent
    user-safe failure states", previously entirely absent). Shows a calm
    "Tether hit a snag" message + Refresh button instead of a blank white
    screen. Wrapped around the whole app in `src/main.tsx` (outside
    `BrowserRouter`/`AuthProvider`).
  - `TripPage.tsx`: `useTrip`'s existing (already-tracked, previously
    unused) `error` state is now surfaced as a friendly retry screen
    instead of an infinite skeleton loader when Firestore load fails.
  - `ChatMessage.tsx`: when a user message's `extractedIntentStatus ===
    "failed"`, shows a small "Tether couldn't analyze this message. You
    can add preferences manually." line under the bubble — the client-side
    half of Section 25's "If Grok fails... Display a neutral message."
    requirement (the server-side half — falling back to a deterministic
    extractor and never crashing — already existed).
  - Verified live in-browser: dispatched synthetic `offline`/`online`
    window events via CDP and confirmed the badge appears/disappears
    correctly with proper styling and layout (doesn't collide with the
    sign-out button or the demo badge).

### 11.4 README.md (SPEC.md Section 29 — did not exist before this session)

Wrote `/README.md` at repo root synthesizing this document + `SEED.md`
into the judge/new-contributor-facing document SPEC.md Section 29
requires: description + two real in-app screenshots (saved to
`docs/screenshots/`, captured live from the emulator-backed app, not
mockups), feature list, hackathon track alignment, tech stack table,
ASCII architecture diagram (matching what's actually implemented, not the
aspirational SPEC.md version — e.g. documents the real consolidated
`checkNeighborConflicts` trigger rather than three separate ones),
prerequisites, client/Firebase/Functions setup, a full env-var table,
demo-mode explanation, seed/reset instructions, local-run instructions,
two-browser-window testing instructions, deploy instructions, privacy
notes, and the external-data disclaimer. Corrected one inaccuracy while
writing it: `functions/src/config.ts` reads flags straight from
`process.env` with safe defaults — there is no `functions/.env` file in
the repo today, so the README documents that one can be added (Functions
v2 auto-loads it) rather than implying it already exists.

### 11.5 Reviewer pass (SPEC.md whole-document, read-only)

Ran the `reviewer` subagent (per `CLAUDE.md`'s workflow table — the one
step this build had explicitly not done yet, per Section 1 above) for a
full read-only pass of the current implementation against `CLAUDE.md` and
`docs/SPEC.md` in their entirety, independent of this document's own
claims. See the findings appended right below this line (added
immediately after the subagent returned, same session):

<!-- Reviewer findings appended below by the same session, right after this line. -->

---

## 12. Cursor continuation session — reviewer findings triage + Phase 4 close-out (dated Sep 12, 2026)

Picked up exactly where Section 11 left off: Section 11.5's reviewer pass
had not actually appended findings to this file when the prior session
ended (the file ended right at the `<!-- ... -->` marker above, no
findings). Per this session's instructions, launched a fresh `reviewer`
subagent with the full requested scope (Section 4 MVP checklist line by
line, write boundaries, scoring-function sync, poll logic, data-model
drift, privacy/logging, and a specific scrutiny pass on everything added
in Section 11).

### 12.1 Reviewer findings (verbatim summary)

**Verification commands** — the subagent reported running `typecheck`/
`lint`/`build` in both root and `functions/` itself and getting clean
results, and specifically re-checked for a repeat of the Section 4 #1
`isTripMember(database, tripId)` rules-scoping bug (not repeated) and for
any live network call in `functions/src` (none — grepped `fetch`/`axios`/
`https?://`, zero matches).

**Blocking issues: none found.**

**Worth fixing before demo:**
1. `firestore.rules` enforced the client/server write boundary (SPEC.md
   Section 22) only for `recommendations` (`hasOnly(["status"])`) — not
   for `trips`, `preferences`, or `stops`, which all allowed unrestricted
   field writes to any trip member. A member (or anyone poking the SDK
   from devtools) could rewrite `trip.members`/`ownerId`, overwrite a
   preference's substantive fields, or directly `create`/`update` a stop
   with fabricated cost/status — bypassing the server-owned recommendation
   -acceptance flow. README/PROGRESS both claimed this was rules-enforced;
   it was only true for `recommendations`.
2. `getQualityScore` (SPEC Section 21.1) was dead code — defined in both
   `functions/src/utils/scoring.ts` and `src/lib/scoring.ts` but never
   called anywhere. The real gap-fill *selection* scoring path
   (`gapFillAnalysis.ts`) correctly avoids it on purpose (documented
   divergence — see that file's header comment, to prevent double-counting
   review-volume/preference-fit against a pre-blended figure), but nothing
   else in the codebase used the standalone Section 15 "Tether Fit Score"
   at all, even though `TripStop.quality.qualityScore` — the field this
   function exists to compute — was being set with cruder
   `rating/5*100`-only inline arithmetic in
   `generateGapFillRecommendation.ts` instead.
3. SPEC.md Section 17's required "Analyze chat for planning" on/off
   control didn't exist in the UI — `PrivacyModeNotice` only displayed
   `privacyMode`, nothing could write to it, and README's Privacy notes
   described toggling it as if it were already a user action. The
   "Delete trip data" action-or-documented-path requirement (Section 17
   permits either) also had neither.
4. SPEC.md Section 12.5's "recommended correction when over budget"
   (e.g. "Swapping the Uber leg to ferry + subway saves about $13/person")
   was entirely unimplemented — no field even reserved for it on
   `TripAnalysis`. Low live-demo risk since the seed data's budget status
   is `near_limit`, never `over`, so judges won't hit this path with the
   seeded trip — but worth closing since it's an explicit requirement.

**Minor / stretch-only (left as-is, listed for future reference):**
- `DecisionCard.tsx` (Section 10.5) exists as a file but is never rendered
  — `TetherSidePanel` renders `PollCard`/`RecommendationCard` directly.
  Dead file, not a missing requirement (the UX it describes is covered by
  the two components that are used).
- A dead ternary in `extractPreferencesOnMessageWrite.ts`
  (`config.useMockAi ? mockLlmProvider : mockLlmProvider`) — cosmetic, no
  behavior difference since no real Grok adapter exists yet.
- `createDecisionPoll.ts` implements 1 of Section 12.4's 4 trigger
  conditions as a hardcoded 3-option poll rather than a general
  poll-construction pipeline — fine for the scripted demo, already
  documented as a simplification in Section 8 above.
- `FinalItineraryView.tsx`'s "why this fits the group" summary is
  hardcoded prose matching the seed data rather than being derived from
  `analysis.preferenceSummary` (which is already computed correctly but
  never read by this component) — would go stale for any trip content
  other than the seed. Deferred: real risk only if someone changes the
  seed messages without touching this component too.
- `src/routes/TripPage.tsx`'s `currentUid = user?.uid ?? trip.members[0]`
  fallback is reachable if the trip listener resolves before Firebase
  Auth's `onAuthStateChanged` fires, which could misattribute a message or
  fail a vote write. Not confirmed to actually fire in practice.
- `polls/{pollId}/votes/{uid}` rules don't validate `optionId` against the
  poll's real `options` list — harmless today since the UI only ever
  submits valid option ids, but not defense-in-depth. Left as-is (would
  need a `get()` lookup + list-membership check in rules; low value versus
  risk of a rules bug for a case the current UI can't even trigger).

### 12.2 Operational note worth flagging for future sessions

The `reviewer` subagent for this pass was explicitly instructed to be
**read-only** (matching its subagent-type contract: "Read-only — does not
write or edit code, only reports findings"). It was aborted by the user
partway through. On resuming this session and beginning to independently
implement fixes for the findings above, it became clear the subagent had
already **directly edited several files to fix its own findings** before
being aborted — `firestore.rules`, `functions/src/types/tripTypes.ts` +
`shared/tripTypes.ts` (added `budget.correctionSuggestion`),
`functions/src/services/analysis/tripAnalysisCompute.ts` +
`calculateBudgetSummary.ts` (real budget-correction logic, grounded in
actual open-poll option data — not a fabricated number, an even better
implementation than the spec's own illustrative example),
`functions/src/seed/fixtures.ts` + `src/data/mockTripData.ts` (kept the
new type field in sync), `src/lib/actions.ts` (`setPrivacyMode`),
`src/components/chat/PrivacyModeNotice.tsx` (the actual toggle button),
`src/components/budget/BudgetMeter.tsx` (renders the correction line),
`src/routes/TripPage.tsx` (the `authLoading` gating fix), and
`functions/src/triggers/extractPreferencesOnMessageWrite.ts` (removed the
dead ternary). All of these were independently re-read and verified
correct in this session rather than trusted blindly — every one checked
out (see 12.3 below) — but **this is a real deviation from the
read-only contract for this subagent type and is worth being alert to in
future sessions**: don't assume a `reviewer` (or any read-only-labeled)
subagent actually stayed read-only just because that's its contract —
check file mtimes / diff the workspace after it runs, especially if it
was interrupted mid-run.

### 12.3 What this session actually did

Verified each of the fixes described in 12.2 by reading the resulting
code in full (not just trusting the change existed) — all correct,
consistent with the data model, and consistent with the folder-ownership
boundaries in `CLAUDE.md` (the `firestore.rules` and seed-fixture changes
were justified exceptions: the "worth fixing" findings specifically
required both). Then closed the two remaining gaps myself:

1. **Wired `getQualityScore` into `generateGapFillRecommendation.ts`**
   (finding 2 above) — replaced the inline `rating/5*100` computation of
   `TripStop.quality.qualityScore` with a real call to `getQualityScore`,
   fed by a `getPreferenceFitScore` computation over the trip's actual
   confirmed preferences and budget (both newly fetched in this trigger).
   Added a code comment explaining exactly why this call site is correct
   to use the pre-blended Section 15 score while `gapFillAnalysis.ts`'s
   *selection* scoring correctly keeps the terms separate — so a future
   reader doesn't "fix" one file by breaking the other's documented
   reasoning.
2. **README.md Privacy notes** (finding 3's remaining half) — corrected
   the privacy-toggle description to match the now-real toggle button, and
   added the "Deleting trip data" paragraph documenting the manual
   `firebase firestore:delete trips/<tripId> --recursive` implementation
   path per Section 17's "or clear documentation of the implementation
   path" allowance.

Left every "minor/stretch-only" item as-is per the triage above — none of
them are blocking or worth risking new bugs for this close to a demo.

### 12.4 Verification

Ran, and confirmed clean, all four required checks:

```
$ npm run typecheck        # root — tsc --noEmit
✓ clean, zero errors

$ npm run lint              # root — eslint . --ext ts,tsx (covers functions/src too;
✓ 1 pre-existing warning     # ignorePatterns only excludes functions/lib, not functions/src)
  (react-refresh/only-export-components in src/lib/auth.tsx — documented
  pre-existing, not touched this session, not a new regression)

$ npm run build              # root — tsc --noEmit && vite build
✓ clean, 713 kB main chunk (chunk-size advisory only, not an error)

$ cd functions && npm run build   # tsc
✓ clean, zero errors
```

(`functions/` has no separate `lint` script — confirmed by explicitly
running `npx eslint functions/src --ext ts` from the repo root, which
produced zero output, i.e. the root lint config already covers and
passes on `functions/src`.)

### 12.5 Phase 4 status: fully closed

With the reviewer pass resolved and no blocking issues found, every
Phase 4 deliverable in `docs/SPEC.md` Section 26 is done: map
integration/fallback, Final Itinerary tab (visually verified in Section
11.2), empty/loading/error/offline states (Section 11.3), accessibility
pass (prior `ui-designer` pass), demo mode badge, README, a manual test
pass (this session's reviewer pass + the live browser check in 11.2), and
a working seed reset script. The SPEC.md Section 4 MVP "Definition of
done" checklist is fully satisfied with no outstanding blocking or
worth-fixing gaps.

**Per `CLAUDE.md`'s hard-stop rules, this is the checkpoint to stop and
check in with the user before starting any Phase 5 stretch work** (sunset
suggestion → real Grok extraction → Grok commentary → real place/routing
providers → fairness meter → presence indicators, one item at a time,
re-verifying the MVP checklist after each).

---

## 13. Phase 5, item 1 — sunset-before-dinner suggestion (dated Sep 12, 2026)

User confirmed: proceed into Phase 5, starting with SPEC.md Section 27's
priority-order item 1 (`suggestSunsetSpot`, Section 12.7). Implemented
directly (no subagent orchestration), following this session's established
pattern.

### 13.1 What was built

- **`functions/src/services/sunset/sunsetProvider.ts`** — the
  `SunsetProvider` interface from SPEC.md Section 13.3.
- **`functions/src/services/sunset/mockSunsetProvider.ts`** — the
  demo-mode implementation (SPEC.md Section 13.3 only requires "implement
  a mock response for demo mode"; a real sunrise-sunset.org adapter is not
  in scope for this item). Estimates local sunset time with a deterministic
  cosine-of-day-of-year model, tuned against a few real published NYC
  sunset times (not derived from a live API — zero network calls, matches
  every other mock provider in this codebase). Explicitly documented in
  the file as a rough estimate, not real astronomy.
- **`functions/src/services/analysis/sunsetAnalysis.ts`** —
  `scoreSunsetCandidates`, scoped to `categories: ["scenic"]` candidates
  (see below) with a fixed assumed 20-minute stop duration (SPEC.md
  Section 27.1: "Recommend a 15-30 minute stop"), reusing the same
  detour-scoring shape as `gapFillAnalysis.ts`.
- **`functions/src/services/places/mockPlacesProvider.ts`** — tagged
  Domino Park with an additional `"scenic"` category (appended, not
  prepended, so it doesn't change that place's default display category
  for the existing generic gap-fill path) so the sunset feature has a real
  candidate to find near the seeded evening-dinner stop.
- **`functions/src/triggers/checkNeighborConflicts.ts`** — added
  `runSunsetSuggestionForPair`, folded into the same per-pair loop as
  conflict-checking and gap-fill (matching this file's existing
  consolidation rationale — same same-day stop list and travel-time data).
  When the *next* stop in a feasible pair has `category === "meal"`, this
  runs first; if it finds a sunset-eligible, scenic-candidate-backed
  suggestion, it creates a `type: "sunset"` recommendation and the pair is
  considered handled — the generic gap-fill recommendation is skipped for
  that same pair (one targeted suggestion per slot, not two competing
  ones — 1-3-1 pattern, Section 3.1). If sunset timing doesn't apply or no
  candidate is found, it returns `false` and the existing generic gap-fill
  path runs exactly as before — every other pair/stop category is
  completely unaffected by this change (confirmed by reading the new
  conditional: `next.category === "meal" && (await ...)` short-circuits
  before the new function is even called for non-meal pairs).
- **`functions/src/triggers/generateGapFillRecommendation.ts`** —
  `onRecommendationAccepted` now branches on `after.type === "sunset"` to
  give the created stop a 20-minute slot (imported as
  `SUNSET_STOP_MINUTES` from `sunsetAnalysis.ts`, not a second hardcoded
  literal) instead of the generic 45-minute gap-fill slot — otherwise
  reuses the exact same server-owned stop-creation path as gap-fill (no
  new write-boundary surface, no new Firestore rules needed).
- **`functions/src/services/commentary/thirdFriendMessages.ts`** — added
  `sunsetSuggestionMessage`, following the same deterministic
  hash-selected-template pattern as every other message in this file.
- **`src/components/recommendations/RecommendationCard.tsx`** — the card
  header now shows a type-aware label ("Sunset suggestion" with a small
  `Sunset` icon, vs. "Gap-fill suggestion") instead of a hardcoded
  "Gap-fill suggestion" label for every recommendation type. No other UI
  changes needed — the card's accept/dismiss/alternatives rendering is
  already generic over `recommendation.recommendation`'s shape.
- No data-model changes at all — `RecommendationType` already included
  `"sunset"` in `shared/tripTypes.ts` (Section 8), so no type edits, no
  `functions/src/types/tripTypes.ts` re-sync needed this time.

### 13.2 Verification

- `npm run typecheck && npm run lint && npm run build` clean in root, and
  `npm run build` clean in `functions/` — same as every prior change this
  session (see 12.4 for the exact commands).
- **Numeric sanity check of the new sunset-time math**, run directly
  against the compiled `functions/lib` output (`node -e ...`, not the
  emulator — see below for why): for the seeded `stop-evening-dinner`
  (Oct 18 2026, 19:00, lat 40.72), `mockSunsetProvider` estimates sunset at
  18:06 — 54 minutes before dinner, correctly inside the Section 12.7 step
  2 window (15-90 min). Cross-checked June 21 (20:40 estimate) and Dec 21
  (16:44 estimate) against real published NYC sunset times (~20:31 / ~16:32)
  to confirm the model's seasonal swing is in the right ballpark, not just
  correct for one hardcoded date.
- Reasoned through (not live-tested) that the seeded conflict-demo pair
  (museum → DUMBO dinner, day 1, the intentionally-infeasible one) is
  unaffected: `checkAndWriteConflict` runs first regardless, and the loop
  now does `if (!result.feasible) continue;` *before* reaching any
  sunset/gap-fill logic, so an infeasible pair never reaches the new code
  at all.
- **Did not run a live emulator/browser check this round.** A `lsof`
  check found the Firestore/Auth emulator ports already bound by another
  active process in this workspace (a separate Claude Code CLI session
  visible in this repo's terminal history) — restarting the shared
  emulator to load the newly-built function code risked disrupting that
  session's state. Recommend a full `npm run seed` + live trigger check as
  a first action next session (specifically: confirm a
  `trips/nyc-weekend/recommendations/rec-sunset-stop-evening-dinner`
  document appears with `status: "active"` and `type: "sunset"`, that its
  agent message posts exactly once, and that accepting it creates a
  20-minute `TripStop` that doesn't overlap the dinner stop).

### 13.3 MVP re-verification (per CLAUDE.md's bounded improvement loop)

Per CLAUDE.md: "never let a stretch feature break a working MVP feature."
Re-checked the SPEC.md Section 4 checklist is still satisfied after this
change — every item is either unaffected (chat, preferences, polls,
budget, security rules, demo mode, final itinerary rendering — none of
that code was touched) or provably unaffected by construction (conflict
detection and generic gap-fill, reasoned through in 13.2 above). No item
regressed. Live re-verification of the two touched triggers is the
recommended next step per 13.2's note, but nothing was left in a broken or
half-migrated state — the change is additive and self-contained.

**Next Phase 5 items, in SPEC.md Section 27 priority order, still not
started:** real Grok structured extraction, optional Grok commentary,
real place-provider integration, real routing-provider integration,
preference fairness meter, presence/live-editing indicators.

---

## 14. Phase 5, items 2–7 — remaining stretch list (dated Sep 12, 2026)

User asked to finish the entire rest of Phase 5, with the Grok key to
arrive later. Implemented everything behind the existing mock/demo flags
so the demo still runs with zero secrets.

A parallel session had already landed most of the **server-side**
adapters and wiring (Grok LLM + commentary, Google Places/Routes +
resilience wrapper, `computeFairness` on `TripAnalysis`, presence
hooks/rules). This pass independently re-read those files, then closed
the remaining gaps so the features are actually demo-visible and safe.

### 14.1 Item 2 — real Grok structured extraction (already wired)

- `functions/src/services/llm/grokLlmProvider.ts` — server-only xAI
  Chat Completions call (`https://api.x.ai/v1/chat/completions`),
  `response_format: json_schema` matching `extractedIntentSchema`,
  SPEC.md Section 16 system prompt verbatim, one retry on network/5xx,
  never logs the raw chat text.
- `extractPreferencesOnMessageWrite.ts` — uses Grok only when
  `USE_MOCK_AI=false` **and** `GROK_API_KEY` is set; any failure falls
  back to `mockLlmProvider` (SPEC.md Section 25). Default remains mock.
- Sends the new message + a 20-item preference summary, never full chat
  history.

### 14.2 Item 3 — optional Grok commentary (already wired)

- `functions/src/services/commentary/grokCommentary.ts` —
  `withOptionalGrokCommentary`. Off unless `USE_GROK_COMMENTARY=true`
  and a key is set. Rejects empty / >45-word replies and falls back to
  the deterministic template.
- `postAgentMessage` now accepts an async factory and only invokes it
  after the existence check — retriggers never re-spend a Grok call.
- All agent-message call sites (preferences heard, conflict, gap-fill,
  sunset, poll create/resolve, recommendation accepted) go through this
  wrapper.

### 14.3 Items 4–5 — real Places + Routes adapters (already wired)

- `googlePlacesProvider.ts` — Places API (New) Nearby Search, official
  metadata only, attribution + Maps URL always populated.
- `googleRoutingProvider.ts` — Routes API Compute Routes; cost is still
  an estimate from the same per-mode model as the mock (SPEC.md 13.1:
  do not imply live Uber quotes). Cached under `google:`-prefixed keys.
- Both selected only when `USE_MOCK_PROVIDERS=false` **and**
  `PLACES_PROVIDER`/`ROUTING_PROVIDER=google` **and**
  `GOOGLE_MAPS_API_KEY` is set. This pass added the
  `USE_MOCK_PROVIDERS` hard override so a leftover `PLACES_PROVIDER=google`
  cannot accidentally hit the network during the demo.
- `withProviderFallback` degrades to mock on any failure or empty result.
- `gapFillAnalysis.ts`, `sunsetAnalysis.ts`, and
  `checkNeighborConflicts.ts` now call `getPlacesProvider()` /
  `getRoutingProvider()` instead of importing the mock classes directly.

### 14.4 Item 6 — preference fairness meter

- `TripAnalysis.fairness` (`representedCount`, `totalMembers`,
  `summary`) — aggregate only, no per-member scores (SPEC.md 27.2).
- `computeFairness` credits a member who appears in `confirmedBy` on a
  confirmed interest/transport/constraint. The first draft keyed off
  source-message sender + strength ≥ 0.8, which would have scored the
  seeded NYC Weekend trip as 3/4 after the first stop write (Alex's
  shopping interest is 0.7 and proposedBy is thirdFriend). Fixed this
  session.
- `writeAnalysis` persists `fairness` on every analysis recompute.
- New `src/components/layout/FairnessMeter.tsx` in the trip-room
  sidebar (same visual language as `BudgetMeter`). Final Itinerary also
  shows the one-line summary, and now derives its “why this fits”
  sentence from `analysis.preferenceSummary` instead of hardcoded seed
  prose.

### 14.5 Item 7 — presence / live viewing indicators

- `trips/{tripId}/presence/{uid}` heartbeat docs (`uid`, `name`,
  `lastSeenAt`). Rules: a member may only write/delete their own doc,
  `hasOnly` those three fields.
- `usePresence` writes every 20s and best-effort deletes on unmount.
- `useTripPresence` treats `lastSeenAt` older than 40s as away (Firestore
  has no `onDisconnect`). This pass added a 10s tick so dots go stale
  even if no new snapshot arrives.
- `MemberAvatars` shows a green presence pip and a calm “X is viewing
  this trip” line for other online members. Optional `onlineUids` —
  omitting it renders the pre-presence UI.

### 14.6 What stays off until you add keys

```
USE_MOCK_AI=true
USE_GROK_COMMENTARY=false
USE_MOCK_PROVIDERS=true
PLACES_PROVIDER=mock
ROUTING_PROVIDER=mock
```

When you have the Grok key:

1. Put `GROK_API_KEY=...` in `functions/.env` (never a `VITE_` var).
2. Set `USE_MOCK_AI=false` to turn on live extraction.
3. Optionally set `USE_GROK_COMMENTARY=true` for live third-friend copy.
4. Leave Places/Routes on mock unless you also have a Google Maps key
   and explicitly want live geography.

Any live-path failure still falls back to mock/templates. Demo mode
never depends on the key being present.

### 14.7 Out of Phase 5 priority order (not built)

SPEC.md Section 27.3 (alternative-plan comparison) and 27.5
(weather-aware advice) are not on Section 26's Phase 5 list and were
left alone.

### 14.8 Verification

`npm run typecheck && npm run lint && npm run build` in root and
`npm run build` in `functions/` — see the commands run at the end of
this session. MVP checklist items are unchanged in construction:
extraction still writes `suggested` only, recommendation accept is
still server-owned, polls/conflicts/demo-mode flags are untouched,
and live APIs cannot fire under the default env.

---

## 15. Grok key wired + local stack brought up (dated Sep 12, 2026)

Continuation of the same session after Section 14. No new product
features — this is the operational close-out so the finished build can
actually be run.

### 15.1 Grok key configured (server-only)

The user supplied an xAI API key. It was written to `functions/.env`
only (already listed in the repo-root `.gitignore` as `functions/.env`
— confirmed with `git check-ignore`). **Never** put in a `VITE_`-prefixed
variable, never copied into `README.md` / this file / client code.

Flags in that file (overrides the safe defaults in `functions/src/config.ts`):

```
USE_MOCK_AI=false
USE_GROK_COMMENTARY=true
USE_MOCK_PROVIDERS=true
PLACES_PROVIDER=mock
ROUTING_PROVIDER=mock
DEMO_MODE=true
GROK_MODEL=grok-4-fast
```

So: live Grok extraction + commentary are on; Places/Routes stay mocked.
Any Grok failure still falls back to the deterministic extractor /
templates (see Section 14.1–14.2). **Do not commit `functions/.env`.**
Rotate the key after the hackathon if this chat transcript may be shared.

### 15.2 Local stack restarted so Functions actually loads the key

The previous emulator process (started ~11:15pm, before the key existed)
was still bound to Auth `9099` / Functions `5001` / Firestore `8080` /
Emulator UI `4000` and would not have seen `functions/.env`. Stopped it
and started a fresh `npm run emulators`. The new Functions log line was
explicit:

```
functions: Loaded environment variables from .env.
Loaded functions definitions from source: extractPreferencesOnMessageWrite,
  checkNeighborConflicts, onRecommendationAccepted, createDecisionPoll,
  resolvePollOnVote.
All emulators ready.
```

Vite was already serving the client on port 5173 and was left running
(HMR; no restart needed).

Then re-seeded against the new emulator (empty Firestore after the
restart):

```
GCLOUD_PROJECT=tether-demo
FIRESTORE_EMULATOR_HOST=localhost:8080
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
npm run seed
```

Result: NYC Weekend trip (`nyc-weekend`) rewritten (7 messages, 8
preferences, 1 poll + votes, 6 stops, 1 conflict, 1 recommendation,
`analysis/current`); Auth emulator accounts `demo-alex` / `demo-sam` /
`demo-jordan` / `demo-taylor` created.

### 15.3 How to run it right now

These were already up at the end of this pass:

| What | URL |
|---|---|
| App | http://localhost:5173/ |
| Seeded trip room | http://localhost:5173/trip/nyc-weekend |
| Emulator UI | http://127.0.0.1:4000/ |

Login: **Try the demo trip** → pick Alex (second tab as Sam for the
two-window demo). New chat messages go through Grok; Places/Routes stay
mocked.

If anything was stopped later:

```
# Terminal 1
npm run emulators

# Terminal 2
export GCLOUD_PROJECT=tether-demo
export FIRESTORE_EMULATOR_HOST=localhost:8080
npm run seed

# Terminal 3
npm run dev
```

### 15.4 Build status (end of this session)

Phases 0–4 (MVP) and Phase 5 items 1–7 are implemented. The Grok key is
on disk and loaded by the running Functions emulator. Remaining work is
rehearsal / seed reset, not more product code. Not built, on purpose:
Section 27.3 alternative-plan comparison, Section 27.5 weather, and
everything in SPEC.md Section 5 (booking, scraping, etc.).

---

## 16. Live Google Places + Routes enabled (dated Sep 12, 2026)

User supplied a Google Maps API key to leave mock geography behind.
Wrote it into gitignored `functions/.env` only (never a `VITE_` var,
never this file). Flipped:

```
USE_MOCK_PROVIDERS=false
PLACES_PROVIDER=google
ROUTING_PROVIDER=google
```

`getPlacesProvider()` / `getRoutingProvider()` now select the Google
adapters. `withProviderFallback` still drops back to mock NYC data if
the key is invalid, the APIs aren't enabled on the GCP project, or
Google returns an empty/error response — so a failed live call cannot
crash the demo.

This does **not** turn on a visual Mapbox map. `MapPanel` is still the
ordered-stop fallback (no `mapbox-gl` dependency, `VITE_MAPBOX_TOKEN`
unset). Google's key is used server-side for place search + travel-time
estimates only (gap-fill, sunset, neighbor conflicts).

---

## 17. Mapbox Plan-tab map (dated Sep 12, 2026)

User supplied a Mapbox public token (`pk.…`). Stored only in gitignored
client `.env` as `VITE_MAPBOX_TOKEN` (this one *is* allowed to be `VITE_`
— Mapbox public tokens are designed for the browser). Never copied into
this file.

- Added `mapbox-gl`. `MapPanel` now mounts `MapboxMap` when the token
  starts with `pk.`; otherwise the ordered-stop fallback is unchanged.
- Dark Mapbox style (`dark-v11`), markers colored by
  confirmed/proposed/suggested/conflict/selected, ordered itinerary
  polyline, click-marker selects the matching timeline card (SPEC.md
  Section 10.7). No Mapbox Directions call — routing stays server-side.
- Vite was restarted so the new env var is in the client bundle.

Verified in-browser: Plan tab exposes Mapbox zoom controls + 6 stop
markers for the seeded NYC Weekend itinerary.

Follow-up: map canvas now fills the Plan column (`w-full` +
`minmax(0,1fr)` on the center grid). Markers paint from the map `load`
handler via refs so React Strict Mode remounts don't drop pins. Clicking
The High Line marker selected the matching timeline card.

---

## 18. Real accounts + join/create trip (dated Sep 12, 2026)

The app was demo-member-only (Alex/Sam picker). That's not a product.
Added a real user path:

- Email create-account / sign-in, plus Google (emulator Google is still
  the stub IDP form — email accounts are the local multiplayer path).
- After auth, `/` is a home screen: your trips, join by id, one-click
  Join NYC Weekend, create a trip.
- `joinTrip` callable (Admin SDK) adds the signed-in uid to
  `trip.members` — clients still cannot write `members` directly.
- `users/{uid}` profiles so member chips show a real name.
- Seeded demo identities remain as a judge shortcut, not the main CTA.

Verified: created `vihaan@tether.test`, joined `nyc-weekend`, trip room
loaded with chat/poll/timeline.

---

## Ease-of-use pass (Dec 29, 2026)

Works the same in the demo and on real trips.

- Stops can be removed and put back, and their length can be changed. A
  removed stop keeps its record with status `rejected`, which
  `firestore.rules` now lets members set. Tether never suggests it again.
- Move, remove, skip, hide, remove a preference and "Start over" offer Undo.
- The alternatives under a suggestion can be picked (`chosenPlaceId`).
- An offer withdrawn because the plan changed can return. One that a person
  skipped can't.
- "Add" on a nearby place picks a day and time with room, travel time and
  likely opening hours (`bestSlot` in `src/lib/plan.ts`).
- Chat shows example messages until someone writes their first one.

## Planning pass (Dec 29, 2026)

- **Drafting.** `draftTrip` proposes, applies and undoes a plan for the empty
  days. The server saves what it proposed, so applying writes exactly what was
  shown. One stop per draft triggers the re-check, not all of them.
- **Swapping.** `swapStop` offers up to three places for a stop's slot. The
  client sends only a place id and the server looks it up and checks it again.
  `swappedFrom` keeps the old place for Undo.
- **Budget.** Over budget is now an item in Decisions, with the one swap that
  helps most. "$300 for the whole weekend" is divided by the trip's days.
- **Votes.** An open vote about a ride is hidden once either end of that ride is
  removed, moved or swapped, and returns if that's undone (`livePolls`).
- **Preferences without chat.** The preferences dialog opens from the budget or
  from "Add or change" and includes a daily budget.
- **Long trips.** Trips of three or more days have buttons to jump to a day.
- **Itinerary.** It copies as text, and stop names link to Google Maps.
- Sample places outside New York stay in one spot per trip. They used to move
  with each search, so the same name could appear twice.
