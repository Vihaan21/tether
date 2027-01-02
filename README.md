# Tether

Tether plans a group trip from the group chat. It reads what each friend
wants, drafts a weekend that fits everyone, and catches the plans that can't
physically work.

![A trip in Tether: chat on the left, the plan drawn as transit lines in the middle, decisions on the right](docs/screenshots/trip-room.png)

## Try it

```bash
npm install
npm run dev
```

Open <http://localhost:5173> and choose **Open the live demo**. It needs no
account, API key or backend.

Five things to try in the demo:

1. **Fix the connection.** Dinner is 22 minutes from the museum and the plan
   leaves 10, so the line is broken. One click repairs it.
2. **Vote on the ride.** The group is split between a ferry and an Uber.
3. **Fill the gap.** Sunday has a free afternoon. Tether suggests one place.
4. **Say what you want.** Type a message and see which preferences it hears.
5. **Draft a new plan.** Tether plans every empty day from what the group
   confirmed, and offers up to two other versions, such as cheaper or closer
   together, with what each one gives up.

Then open any stop with the pencil to change its time or swap it for something
else that fits. Click the budget to lower it, and Tether finds the swap that
saves the most. **Final itinerary** copies as text, exports to a calendar and
prints.

"Join as Sam" opens a second tab as another traveler, and the two stay in sync.
The demo runs in your browser on sample data, and the other travelers are
scripted. Trips you create with an account use Firebase and sync between people.

## How it works

| Step | What happens | Where |
|---|---|---|
| Listen | A message becomes structured preferences that someone confirms or removes | [`services/llm`](functions/src/services/llm) |
| Check | Every pair of neighboring stops is tested for travel time plus a 10-minute buffer | [`conflictAnalysis.ts`](functions/src/services/analysis/conflictAnalysis.ts) |
| Fill | Places near a long gap are filtered by hard constraints, then scored on fit, quality and detour | [`gapFillScoring.ts`](functions/src/services/analysis/gapFillScoring.ts) |
| Draft | A search over each empty day keeps the plans that best cover what people asked for, with two meals and no broken rules | [`draftPlan.ts`](functions/src/services/analysis/draftPlan.ts) |
| Swap | Places that are open, allowed and reachable in the same slot, so nothing else moves | [`swapStop.ts`](functions/src/services/analysis/swapStop.ts) |
| Decide | A poll opens only when members want different things, with one recommended option | [`transportPoll.ts`](functions/src/services/analysis/transportPoll.ts) |

### What makes a suggestion good

Anything that breaks a confirmed rule is dropped first: diet, things the group
ruled out, what's left of that day's budget, opening hours, walking limits and
the time available. What remains is ranked on rating (45%), detour (25%), number
of reviews (15%) and fit with what people asked for (15%). Then context counts:
no second lunch, no second museum in a row, no park after dark. Confirming a new
preference re-checks every open suggestion.

[`recommendations.test.ts`](functions/test/recommendations.test.ts) describes
groups and checks who gets what. [`extraction.test.ts`](functions/test/extraction.test.ts)
covers what Tether should and shouldn't hear.
[`draftPlan.test.ts`](functions/test/draftPlan.test.ts) drafts trips for 120 random
groups in four cities and checks every stop against every rule.

Some decisions behind it:

- **The language model only reads chat.** Travel time, cost, scoring and votes
  are plain functions, so the same plan always gets the same answer.
- **The demo runs the server's code.** Those functions have no Firebase
  dependency, so Cloud Functions and the in-browser demo import the same files.
- **Every outside service can fail.** Grok, Google Places and Google Routes sit
  behind interfaces with timeouts, one retry and a deterministic fallback. The
  map falls back to a drawn route if tiles don't load.
- **Clients can't write what the server decides.** Conflicts, recommendations
  and Tether's own messages are written only by Cloud Functions, enforced in
  [`firestore.rules`](firestore.rules).
- **One suggestion at a time.** At most two alternatives, one tap to take either, and one main action.
- **Easy to change your mind.** Drafting, swapping, moving, removing, skipping, hiding and starting over all have Undo, and removed stops stay one click from coming back.
- **No proposing what won't work.** A place you add starts at a time that is reachable and when it's likely open. If no such time is left, Tether says so.

```text
React client ── Firestore listeners ──▶ trips/{id}/messages, stops, polls, …
                                              │ triggers
                                              ▼
                                       Cloud Functions
                                              │ interfaces with fallbacks
                                              ▼
                          Grok · Google Places · Google Routes
```

Built with React, TypeScript, Vite, Tailwind, dnd-kit, MapLibre, Firebase
(Auth, Firestore, Functions) and Zod.

![The finished itinerary, laid out as a printable timetable](docs/screenshots/itinerary.png)

## Run the full stack

You need Node 22 and Java 11 or later (for the Firestore emulator).

```bash
npm install
npm --prefix functions install
cp .env.example .env        # points the client at the local emulators
npm --prefix functions run build
npm run emulators           # leave running
```

In a second terminal, run `npm run dev`, create an account and start a trip.
[SEED.md](SEED.md) covers loading the sample trip into Firestore.

### Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Turn on the live services

Everything defaults to built-in sample data. To use real providers, create
`functions/.env`. These keys stay on the server.

| Variable | Default | Set it to |
|---|---|---|
| `USE_MOCK_AI` | `true` | `false` to extract preferences with Grok |
| `GROK_API_KEY` | none | Your xAI key |
| `GROK_MODEL` | `grok-4.20-0309-non-reasoning` | Any current xAI model |
| `USE_GROK_COMMENTARY` | `false` | `true` to let Grok word Tether's chat messages |
| `USE_MOCK_PROVIDERS` | `true` | `false` to allow the Google providers |
| `PLACES_PROVIDER`, `ROUTING_PROVIDER` | `mock` | `google` |
| `GOOGLE_MAPS_API_KEY` | none | A key with the Places (New), Routes and Geocoding APIs enabled |

The client needs the `VITE_FIREBASE_*` values from your Firebase project and
`VITE_USE_FIREBASE_EMULATOR=false`. Anything starting with `VITE_` is public, so
never put a secret there. The map and destination search need no key;
`VITE_MAPBOX_TOKEN` switches destination search to Mapbox.

## Deploy

The demo is a static site. Run `npm run build` and serve `dist/` from any host
that rewrites unknown paths to `index.html`. Without `VITE_FIREBASE_*` values,
sign-in is hidden and the demo still works.

For the whole app:

```bash
firebase use --add
npm run build
firebase deploy --only hosting,functions,firestore
```

Build with `VITE_USE_FIREBASE_EMULATOR` unset or `false`, or the deployed site
will look for emulators on the visitor's machine.

## Privacy

Tether reads messages only while listening is switched on for a trip, and anyone
in the trip can switch it off. It looks for travel preferences and does not infer
health, identity or finances. Everything it hears is visible and removable.
Function logs hold ids and timings, never chat text. Tether never books or pays
for anything.

There is no delete button yet. To remove a trip:
`firebase firestore:delete trips/<tripId> --recursive`.

## Data and credits

Demo ratings, prices and travel times are samples, not live quotes. Map tiles
come from [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, data from
OpenStreetMap. Destination search uses [Open-Meteo](https://open-meteo.com) and
GeoNames (CC BY 4.0).

Tether began at HackCMU. The original product spec is in
[docs/SPEC.md](docs/SPEC.md) and the build log in
[docs/PROGRESS.md](docs/PROGRESS.md).
