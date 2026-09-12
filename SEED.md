# Seeding the NYC Weekend demo trip

Minimal, functional instructions. The full README (setup, deploy, testing)
is owned by another agent and will supersede this file.

## What gets seeded

`functions/src/seed/seedNycWeekend.ts` writes the fixed "NYC Weekend" demo
trip into Firestore, matching `docs/SPEC.md` Section 18 exactly:
members Alex/Sam/Jordan/Taylor, seed chat messages, preferences, an open
transport poll (ferry+subway / Uber XL / rental car) with two votes
already cast, a seeded itinerary (High Line → Whitney Museum → an
intentionally-impossible dinner trip to DUMBO that trips conflict
detection), a ferry stop on day 2 followed by a large gap, a suggested
Chelsea Market gap-fill recommendation, one active `TripConflict`, one
active `TripRecommendation`, and an `analysis/current` summary doc.

The trip id is always `nyc-weekend` (`DEMO_TRIP_ID` in
`src/data/mockTripData.ts`).

## Option A — Firestore emulator (fastest, no real project needed)

```bash
npm install
cd functions && npm install && cd ..
firebase emulators:start --only firestore,auth &   # or: npm run emulators
export FIRESTORE_EMULATOR_HOST=localhost:8080
export GCLOUD_PROJECT=tether-demo   # must match .firebaserc / the client's fallback projectId
npm run seed
```

`npm run seed` does three things: syncs shared types into `functions/`, writes
the NYC Weekend trip data into Firestore (`functions/src/seed/seedNycWeekend.ts`),
and provisions the four demo-member Auth Emulator accounts with fixed uids
matching `trip.members` (`scripts/seedDemoAuthUsers.mjs`, run standalone as
`npm run seed:auth`). The Auth accounts are required: Firestore's security
rules only allow a signed-in uid that appears in `trip.members` to read/write
the trip, so the login screen's demo member picker needs these exact-uid
accounts to exist before "Join as Alex" (etc.) can sign in.

Then run the client with `VITE_DEMO_MODE=true` and
`VITE_USE_FIREBASE_EMULATOR=true` in `.env` (this is the default in
`.env.example`). The client always talks to real Firestore/Auth — in demo
mode that means the local emulator instead of a live project — so the
emulator must be running for the app to load any trip data. This is
required (not optional) for the two-window live-sync demo flow: two tabs
each authenticate as a different seeded member (via the login screen's
demo picker) against the Auth emulator, then read/write the same trip
through real `onSnapshot` listeners.

## Option B — Real Firebase project

```bash
firebase login
firebase use <your-project-id>
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
npm run seed
```

## Resetting the demo before a run-through

The seed script is idempotent: it deletes the existing `nyc-weekend` trip
subtree (messages, preferences, polls + votes, stops, conflicts,
recommendations, analysis) before rewriting it. Just re-run `npm run seed`.

## Notes / follow-ups for other agents

- `src/data/mockTripData.ts` is the source of truth for the demo fixture
  shape. `functions/src/seed/fixtures.ts` is a duplicate (Cloud Functions
  deploy only zips `functions/`, so it can't import across the package
  boundary) — keep them in sync if the fixture shape changes.
- `shared/tripTypes.ts` is the source of truth for all data model types.
  `functions/src/types/tripTypes.ts` is a synced copy — run
  `npm run sync-types` from the repo root after editing shared types.
- Backend: trigger stubs exist at `functions/src/triggers/*` and are ready
  to be wired into `functions/src/index.ts`.
- Frontend: `src/hooks/useTrip*.ts` already provide live Firestore
  listeners with an automatic demo-mode fallback to the fixtures above —
  build UI against those hooks rather than querying Firestore directly.
