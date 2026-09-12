# Project: Tether

## Full spec — read first
The complete product spec, data model, acceptance criteria, phase plan,
README requirements, env vars, and quality bar live in **`docs/SPEC.md`**.
Read it in full before starting any feature work. This file only holds
the condensed operating rules and agent-facing structure — SPEC.md is
the source of truth if anything here and SPEC.md ever disagree.

## Idea
A shared, live travel-planning canvas where a group of 2-6 friends talks
in normal language, Tether extracts preferences, recommends a
constrained-optimization itinerary, flags impossible schedules, fills
dead time with quality stops, and resolves group decisions with targeted
polls instead of a wall of options. See SPEC.md Section 1-4 for full
product definition, principles (1-3-1 pattern, bounded AI authority), and
MVP scope.

## Tech stack
- Frontend: React + Vite, TypeScript (strict), Tailwind CSS
- Realtime + DB: Firebase Firestore (snapshot listeners — no custom
  sockets/CRDTs)
- Backend logic: Firebase Cloud Functions
- AI: xAI Grok API (server-side only; mocked behind `USE_MOCK_AI` until
  stretch phase — see SPEC.md Section 5)
- Places/Routing: provider-abstracted, `mock` by default
  (`PLACES_PROVIDER`, `ROUTING_PROVIDER` env vars) — never depend on a
  live external API to run the demo
- Full env var list: SPEC.md Section 30

## Folder ownership → subagent mapping
| Subagent | Owns | Key SPEC.md sections |
|---|---|---|
| `database` | Firestore schema, security rules, seed/fallback demo trip (NYC Weekend) | Data model, seed script |
| `backend` | Cloud Functions: preference extraction, conflict check, gap-fill scoring, poll resolution, Grok adapter | Optimization heuristic, feature pseudocode |
| `frontend` | Trip room shell, chat, timeline, decision cards, polls, `onSnapshot` wiring | MVP end-to-end demo flow |
| `ui-designer` | Visual polish pass (dark blue/white design system, accessibility) using `frontend-design`/`ui-ux-pro-max` skills — applies after `frontend` has working components | Implementation Quality Bar |
| `tester` | Verifies each MVP acceptance criterion before it's marked done — never fixes, only reports | MVP required demo flow, Quality Bar |
| `reviewer` | Final read-only pass against SPEC.md before demo rehearsal | Whole document |

## Non-negotiable product rules (see SPEC.md Section 3 for full detail)
- Never make the demo depend on a live external API succeeding.
- No API key in browser code — secrets stay server-side, never in
  `VITE_`-prefixed vars.
- One recommendation, up to two alternatives, one primary action — don't
  create choice overload.
- Polls only when there's a genuine group tradeoff, not for every
  decision.
- Explicit hard constraints (dietary, budget cap, no-early-mornings,
  etc.) filter/block options — never inferred from vague messages, never
  used to infer sensitive traits.
- AI extracts, explains, and recommends. AI never books, spends money,
  or overrides a hard constraint.

## Workflow
`database` sets up schema + seed/fallback data first (unblocks everyone
else) → `backend` and `frontend` build in parallel against the fixed
data model and SPEC.md's Immediate First Actions order (Section 32:
scaffold → types → demo fixtures → data services → trip room shell →
two-browser sync check → THEN preference extraction/polls/conflict/gap
fill) → `tester` checks each MVP acceptance criterion as features land →
`ui-designer` does a polish pass once core flows work → `reviewer` does
a final check against SPEC.md before demo rehearsal.

## Improvement loop — bounded, not indefinite
**Phase 1 (MVP):** build → test → fix → retest, looping automatically
until every MVP acceptance criterion in SPEC.md passes. Do not mark a
task done if its test fails.

**Phase 2 (stretch, only after Phase 1 is 100% done):** work down
SPEC.md Section 27's stretch list in priority order (sunset suggestion →
real Grok extraction → Grok commentary → real place/routing providers →
fairness meter → presence indicators), one item at a time. After each
item, re-verify the MVP checklist above STILL passes before moving to
the next — never let a stretch feature break a working MVP feature.

**HARD STOP:**
- Do not start Phase 2 within 2 hours of demo time.
- Do not make any changes at all within 30 minutes of demo time.
- Use that final window only for rehearsal, seed reset, and critical
  bug fixes — see SPEC.md Section 26 for the full phase breakdown.

## Definition of done, before marking anything complete
Verify against SPEC.md Section 31 (Implementation Quality Bar):
compiles clean, works in browser, Firestore paths/shapes correct, no
secrets leaked to client bundle, demo mode still works, no duplicate
agent messages/conflicts, matches the design system, has loading/failure
states, doesn't create choice overload.