# Tether

**Tether turns messy group-trip chat into one realistic, personalized,
group-approved itinerary — without overwhelming friends with endless
options.**

A live, shared travel-planning canvas for 2–6 friends. Tether reads an
opted-in group chat, extracts explicit preferences, recommends a
constrained-optimization itinerary, flags impossible schedules before they
ruin the trip, fills dead time with one quality suggestion instead of a
wall of options, and resolves genuine group tradeoffs with a targeted poll
instead of more group-chat chaos.

Built for HackCMU. Full product spec, data model, and phase plan live in
[`docs/SPEC.md`](docs/SPEC.md); day-to-day build history and current
status live in [`docs/PROGRESS.md`](docs/PROGRESS.md).

![Trip room — chat, live third-friend messages, and the decision inbox](docs/screenshots/trip-room-chat.png)

![Final itinerary — day-by-day plan with costs, transport, and open decisions](docs/screenshots/final-itinerary.png)

---

## Core features

- **Live shared trip room** — chat, preferences, polls, and itinerary
  changes sync instantly across every open browser via Firestore
  `onSnapshot` listeners. No custom sockets or CRDTs.
- **Preference extraction ("What Tether heard")** — new chat messages are
  parsed into structured, editable preference chips (interest, budget,
  transport, constraint, pace) that anyone can confirm or dismiss.
- **Targeted decision polls** — a poll only appears when there's a genuine
  group tradeoff (e.g. ferry+subway vs. Uber XL vs. rental car), always
  with exactly one recommended option, transparent cost/time/experience
  tradeoffs, and a maximum of three choices.
- **Conflict detection** — dragging a stop into an impossible travel-time
  arrangement raises a visible conflict card, a timeline flag, and exactly
  one idempotent "third-friend" chat message explaining what doesn't work.
- **Gap-fill recommendations** — a large free gap between two stops
  produces one quality, route-compatible suggestion (rating, review count,
  cost, detour time, and up to two transparently-shown alternatives) that
  a user must explicitly accept.
- **Sunset-before-dinner suggestion** — when a dinner stop's timing lands
  15-90 minutes after local sunset, Tether looks for one nearby scenic spot
  on the way and suggests a brief (15-30 min) stop to catch it — still just
  one suggestion, never auto-added.
- **Budget meter** — a deterministic, transparent running total per person
  against the group's target, recomputed after every stop/transport/poll
  change.
- **Group-balance meter** — a gentle completeness check of whether each
  traveler has at least one confirmed interest/constraint represented.
  Never a competitive score between friends.
- **Presence indicators** — a green dot (and a short “is viewing” line)
  on members who currently have the trip room open. Visual polish only;
  multiplayer still works entirely via Firestore listeners.
- **Final Itinerary view** — a clean day-by-day plan with transport legs,
  costs, ratings, and a plain-language summary of why the plan fits the
  group, plus a banner for anything still unresolved.
- **Demo mode** — the entire flow above works with zero live external API
  calls (no Grok key, Maps key, or Mapbox token required). A visible "Demo
  data mode" badge tells judges/users when this is active.
- **1–3–1 decision pattern everywhere** — one recommendation, at most two
  meaningful alternatives, one primary action. Tether never shows a wall
  of options.

## Hackathon track alignment

- **Optimization** — itinerary construction is a practical heuristic over
  a real multi-objective function (preference fit, place quality, route
  efficiency, group consensus, budget overrun, schedule risk, decision
  burden — see `docs/SPEC.md` Section 2). Filtering → scoring → greedy
  insertion → feasibility recheck, not a black box.
- **Traveling** — real coordinates, travel legs with estimated time/cost
  per transport mode, place-quality evidence (rating + review count, not
  rating alone), and explicit opening-hours/schedule feasibility checks.
- **Multiplayer** — a genuinely shared, real-time group planning surface
  built on Firestore snapshot listeners; verified across multiple
  simultaneously signed-in browser windows/tabs.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite, TypeScript (strict), Tailwind CSS, React Router, dnd-kit |
| Realtime + DB | Firebase Firestore (`onSnapshot` listeners) |
| Auth | Firebase Auth (Google Sign-In, or fixed-uid demo accounts for the seeded trip) |
| Backend | Firebase Cloud Functions v2 (Node 22, TypeScript, Admin SDK) |
| AI | xAI Grok API — server-side only, mocked behind `USE_MOCK_AI` (default `true`) |
| Places / Routing / Sunset | Provider-abstracted interfaces, `mock` implementations by default (`PLACES_PROVIDER`, `ROUTING_PROVIDER`) |
| Validation | Zod (runtime schema validation for LLM/structured output) |
| Tooling | ESLint, TypeScript strict mode, Firebase Emulator Suite |

## Architecture

```text
React + Vite Client
  ├─ Firebase Auth (Google Sign-In or fixed-uid demo accounts)
  ├─ Firestore realtime listeners (useTrip*, useTripMessages, ...)
  ├─ Chat · Timeline/Map · Decision inbox · Final Itinerary UI
  └─ Client writes only allowed collaborative state (Section 22 boundary)
          │
          ▼
Firebase Firestore
  ├─ trips/{tripId}
  ├─ trips/{tripId}/messages, preferences, polls(+votes), stops
  ├─ trips/{tripId}/conflicts, recommendations, analysis/current
  └─ routeCache/{cacheKey}                         (server-managed only)
          │
          ▼
Firebase Cloud Functions v2 (trips/{tripId}/** triggers)
  ├─ extractPreferencesOnMessageWrite   (Section 12.1)
  ├─ checkNeighborConflicts             (conflict-check + gap-fill + budget,
  │                                      consolidated — Section 12.2/12.3/12.5)
  ├─ onRecommendationAccepted           (server-owned stop creation, Section 22)
  ├─ createDecisionPoll / resolvePollOnVote (Section 12.4)
  └─ Provider adapters: llm, routing, places, sunset, cache, commentary
          │
          ▼
Server-only integrations (mocked by default, never required for the demo)
  ├─ Grok API            (USE_MOCK_AI=true → mockLlmProvider)
  ├─ Routing provider     (ROUTING_PROVIDER=mock → deterministic NYC routes)
  ├─ Places provider      (PLACES_PROVIDER=mock → static NYC candidate set)
  └─ Sunset provider      (stretch-only, not implemented)
```

**Write-boundary note:** clients may only send their own messages, vote for
themselves, drag/update stops, and flip a recommendation's `status` field.
Agent messages, conflicts, recommendations, and analysis summaries are only
ever written by Cloud Functions using the Admin SDK — this is enforced by
`firestore.rules`, not just app-level convention (see `docs/PROGRESS.md`
Section 3 for the exact rule and the accept-flow sequence).

---

## Prerequisites

- Node.js 22+ and npm.
- The [Firebase CLI](https://firebase.google.com/docs/cli) (`npm i -g
  firebase-tools`, or rely on the `firebase-tools` devDependency already in
  `package.json` via `npx firebase ...`).
- No API keys are required to run the full demo flow (see [Demo mode](#demo-mode-no-api-keys-required) below).

## Client installation

```bash
npm install
cd functions && npm install && cd ..
cp .env.example .env   # defaults already enable demo mode + the emulator
```

## Firebase setup

Local development uses the **Firebase Local Emulator Suite** — no real
Firebase project is required to run or demo the app. `.firebaserc` pins the
project alias to `tether-demo`, which only needs to exist as a namespace
for the emulators, not as a real deployed project.

To eventually deploy to a real project instead:

```bash
firebase login
firebase use --add        # pick or create a real Firebase project
```

Then fill in the real `VITE_FIREBASE_*` values in `.env` and set
`VITE_USE_FIREBASE_EMULATOR=false`.

## Cloud Functions setup

Functions live in `functions/` as an independent TypeScript package (Cloud
Functions deploys only zip the `functions/` directory, which is also why
`shared/tripTypes.ts` is mirrored into `functions/src/types/tripTypes.ts` —
run `npm run sync-types` from the repo root after editing shared types, or
just run `npm run seed`, which does this automatically).

```bash
cd functions
npm install
npm run build       # tsc — must be clean before deploying or seeding
```

---

## Environment variables

Copy `.env.example` to `.env` (client) — see the file for the full list.
**Never** put secrets in a `VITE_`-prefixed variable; those are bundled
into the public browser build.

The "Functions" variables below are read directly from `process.env`
(`functions/src/config.ts`) and all default to safe/mocked values, so
**no functions-side `.env` file is required to run the demo**. To
override them for real-provider integration (Phase 5 stretch work only),
create `functions/.env` (Firebase Functions v2 loads it automatically) or
pass `--set-env-vars` at deploy time.

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY` / `AUTH_DOMAIN` / `PROJECT_ID` / `STORAGE_BUCKET` / `MESSAGING_SENDER_ID` / `APP_ID` | Client | blank / `tether-demo` fallback | Firebase Web SDK config. Not needed at all when using the emulator. |
| `VITE_MAPBOX_TOKEN` | Client | unset | Enables the real Mapbox map. Falls back to an ordered-stop route summary when unset (Section 10.7). |
| `VITE_DEMO_MODE` | Client | `true` | Shows the "Demo data mode" badge. |
| `VITE_USE_FIREBASE_EMULATOR` | Client | `true` | Points the Firebase Web SDK at the local emulators instead of a live project. |
| `VITE_FIRESTORE_EMULATOR_HOST` / `_PORT` | Client | `127.0.0.1` / `8080` | Firestore emulator address. |
| `VITE_AUTH_EMULATOR_URL` | Client | `http://127.0.0.1:9099` | Auth emulator address. |
| `GROK_API_KEY` | Functions (server-only) | unset | xAI Grok key. Never required — extraction uses the mock provider unless `USE_MOCK_AI=false` **and** this is set. Failures fall back to the mock extractor automatically. |
| `GROK_MODEL` | Functions | `grok-4-fast` | xAI model slug for extraction/commentary. |
| `USE_MOCK_AI` | Functions | `true` | Use the deterministic mock preference extractor instead of a real Grok call. |
| `USE_GROK_COMMENTARY` | Functions | `false` | Optional Grok-generated chat commentary; falls back to deterministic templates when off or if the call fails. |
| `DEMO_MODE` | Functions | `true` | Server-side mirror of demo mode. |
| `USE_MOCK_PROVIDERS` | Functions | `true` | Force mock routing/places adapters even if `PLACES_PROVIDER`/`ROUTING_PROVIDER` say otherwise. Leave `true` for the hackathon demo. |
| `PLACES_PROVIDER` / `ROUTING_PROVIDER` | Functions | `mock` | `mock` or `google`. `google` also requires `GOOGLE_MAPS_API_KEY` and `USE_MOCK_PROVIDERS=false`. Any live-API failure falls back to mock data. |
| `GOOGLE_MAPS_API_KEY` / `MAPBOX_SERVER_TOKEN` | Functions | unset | Server-only keys for a real Places/Routes provider. Unused while providers are `mock`. |

## Demo mode (no API keys required)

"Demo mode" means the server-side AI/Places/Routing/Sunset **providers**
are mocked (deterministic, no network calls) — it does **not** mean
Firestore itself is mocked. Every read/write still goes through real
Firestore (via the local emulator, in this mode), so live multi-window
sync genuinely works, it just never depends on a third-party API
succeeding. This is a hard product requirement — see `CLAUDE.md` and
`docs/SPEC.md` Section 18.

Defaults in `.env.example` already enable full demo mode:

```bash
VITE_DEMO_MODE=true
VITE_USE_FIREBASE_EMULATOR=true
# functions/.env (or the emulator's default env)
USE_MOCK_AI=true
USE_MOCK_PROVIDERS=true
PLACES_PROVIDER=mock
ROUTING_PROVIDER=mock
```

## Seeding / resetting the NYC Weekend demo trip

The seed script is **idempotent** — it deletes and rewrites the entire
`nyc-weekend` trip subtree every time, so it's always safe to re-run
before a demo. Full details in [`SEED.md`](SEED.md); summary:

```bash
# Terminal 1 — start the emulators (Firestore + Auth + Functions)
npm run emulators

# Terminal 2 — seed the trip data + the 4 demo Auth accounts
export GCLOUD_PROJECT=tether-demo
export FIRESTORE_EMULATOR_HOST=localhost:8080
npm run seed
```

`npm run seed` runs three steps: `sync-types` (mirrors shared types into
`functions/`), the actual Firestore seed (`functions/src/seed/seedNycWeekend.ts`
— trip, 7 messages, 8 preferences, 1 transport poll with 2 pre-cast votes,
6 stops including one intentionally-impossible travel segment, 1 conflict,
1 gap-fill recommendation, and an `analysis/current` summary), and
`seed:auth` (provisions the fixed-uid `demo-alex`/`demo-sam`/`demo-jordan`/
`demo-taylor` Auth Emulator accounts that the login screen's demo picker
signs into — required because Firestore rules only allow members of
`trip.members` to read/write).

## Running locally

```bash
# Terminal 1
npm run emulators

# Terminal 2 (after emulators are up)
export GCLOUD_PROJECT=tether-demo
export FIRESTORE_EMULATOR_HOST=localhost:8080
npm run seed

# Terminal 3
npm run dev
```

- App: <http://localhost:5173/> → demo trip room at
  <http://localhost:5173/trip/nyc-weekend>
- Emulator UI (inspect Firestore/Auth data directly):
  <http://127.0.0.1:4000/>

From the login screen, choose **"Try the demo trip"**, then pick a seeded
member (Alex, Sam, Jordan, or Taylor) to sign in as.

## Testing in two browser windows

Auth uses `browserSessionPersistence` (not the Firebase default) so each
**tab** — not just each browser — can be signed in as a different demo
member simultaneously:

1. Open <http://localhost:5173/trip/nyc-weekend> in one tab, sign in as **Alex**.
2. Open the same URL in a second tab (or a second window), sign in as **Sam**.
3. Send a chat message in one tab → it appears live in the other.
4. Vote on the transport poll in one tab → the vote count and resolution
   state update live in the other.
5. Drag a stop on the Plan tab in one tab → the timeline updates live in
   the other, and a genuinely infeasible arrangement raises a conflict
   card + one third-friend message in both.

See `docs/SPEC.md` Section 23 for the full manual QA checklist (preference
extraction, poll resolution edge cases, gap-fill accept/dismiss, and
security-rule checks for non-members).

## Deployment

```bash
# Build the client
npm run build              # tsc --noEmit && vite build → dist/

# Build + deploy functions
cd functions && npm run build && cd ..
firebase deploy --only functions

# Deploy hosting (serves dist/, SPA rewrite already configured in firebase.json)
firebase deploy --only hosting

# Or both together
firebase deploy --only functions,hosting
```

Deploying against a real project requires real `VITE_FIREBASE_*` values in
`.env` (with `VITE_USE_FIREBASE_EMULATOR=false`) and, if you want to move
past demo mode, a real `GROK_API_KEY` plus flipping `USE_MOCK_AI=false` —
neither is required for the hackathon demo itself.

---

## Privacy notes

- Tether only analyzes chat in a trip room after the group's
  `settings.privacyMode` is `chat_analysis_on` (the default). Any trip
  member can switch a trip to `manual_only` (and back) with the "Turn off
  analysis" / "Turn on analysis" button shown by `PrivacyModeNotice` in the
  Chat tab — this is a real, live-synced setting, not just a display —
  which disables all automatic extraction; the chat UI visibly says so.
- Every extracted preference is visible, editable, confirmable, and
  dismissible — nothing is silently applied to the plan.
- Tether never infers sensitive traits, health information, disability,
  finances beyond an explicitly stated budget number, or location from
  chat text. Hard constraints (dietary, budget cap, no-early-mornings,
  etc.) must be explicit.
- Cloud Function logs never include full chat text — only message/event
  IDs, status, and timing (see `extractPreferencesOnMessageWrite.ts`'s
  error logging for the pattern to follow if you add new server logic).
- No background/passive location tracking of any kind.
- **Deleting trip data**: there is no in-app "Delete trip data" button in
  this build (SPEC.md Section 17 permits documenting the implementation
  path instead). To delete a trip and everything under it, delete the
  `trips/{tripId}` document and its subcollections (`messages`,
  `preferences`, `polls` + nested `votes`, `stops`, `conflicts`,
  `recommendations`, `analysis`, `events`) — e.g. with the Firebase CLI:
  `firebase firestore:delete trips/<tripId> --recursive`, or via the
  Emulator UI / Firebase console for local/demo data. This is a manual
  admin action today, not something a client can trigger directly (no
  Firestore rule grants trip deletion — `allow delete: if false` on the
  `trips` collection).

## External-data disclaimer

Routing durations, transport cost estimates, ratings, review counts, and
place availability are either **mock demo data** (in demo mode, which is
the default and what judges will see) or, if real providers are ever
enabled, provider-supplied estimates that can change. Nothing in this app
represents a live, bookable quote — Tether never books or pays for
anything (see `CLAUDE.md`'s non-negotiable product rules).

---

## Project status

See [`docs/PROGRESS.md`](docs/PROGRESS.md) for the full, continuously
updated build log: what's implemented, what's been verified live against
the emulator suite, real bugs found/fixed along the way, and what's still
open. As of this README, the SPEC.md Section 4 MVP checklist, Phase 4
(polish/resilience), and Phase 5 stretch items 1–7 (sunset suggestion,
real Grok extraction, Grok commentary, real Places/Routes adapters,
fairness meter, presence indicators) are all implemented. Real Grok /
Google calls stay **off by default** — the demo still runs with zero
external API keys. Give `GROK_API_KEY` (and optionally flip
`USE_MOCK_AI=false` / `USE_GROK_COMMENTARY=true`) when you want the live
path; any failure falls back to the mock extractor and templates.

## Repository layout

```text
/
├─ src/                  # React client (routes, components, hooks, lib)
├─ functions/            # Cloud Functions (triggers, provider services, seed script)
├─ shared/tripTypes.ts   # Source of truth for all data model types
├─ docs/SPEC.md          # Full product spec (source of truth for product decisions)
├─ docs/PROGRESS.md      # Running build log / handoff document
├─ firestore.rules       # Security rules (member-only trip access)
├─ SEED.md               # Seeding quick-reference
└─ .env.example          # All environment variables, documented inline
```
