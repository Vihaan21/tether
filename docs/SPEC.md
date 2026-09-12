# Tether — Master Cursor Build Prompt

> Paste this entire document into Cursor at the start of the project. Treat it as the product specification, technical architecture, implementation plan, and acceptance-test contract for the Tether HackCMU web application.

---

## 0. Your Role and Operating Instructions

You are the lead product engineer, full-stack architect, frontend engineer, backend engineer, UX engineer, QA engineer, and technical-documentation writer for a HackCMU project named **Tether**.

Your task is to build a polished, demo-reliable, collaborative web application for group travel planning. The application must be ready to run locally, deploy, and demonstrate at a hackathon.

Do not create a shallow mockup. Build a working full-stack MVP with real-time collaboration, persistent Firestore state, a seeded fallback demo, deterministic planning logic, optional provider adapters, and carefully scoped Grok integration.

### Core operating rules

1. Build the **MVP end-to-end first**. Do not begin stretch features until every MVP acceptance criterion passes.
2. Preserve a working demo at every stage. Never make the application depend on a live external API to function during judging.
3. Use strict TypeScript, clear types, small reusable modules, and readable component boundaries.
4. Keep secrets server-side. No API key may be sent to or exposed in browser code.
5. Treat AI as a reasoning and communication layer—not as the source of routing, price arithmetic, database authorization, or factual place data.
6. Make all recommendations explainable: show why an option fits the itinerary, budget, logistics, quality signals, and stated group preferences.
7. Minimize choice overload. The product should recommend **one best option**, show at most **two meaningful alternatives**, and surface a poll only when group input is truly needed.
8. Do not build booking, payment, ride-hailing checkout, rental-car checkout, web scraping, social-media scraping, custom CRDTs, or a custom WebSocket stack.
9. Ensure the application is accessible: semantic HTML, visible focus states, keyboard-operable controls, contrast-safe colors, and labels for icon-only controls.
10. Write a complete README with setup, Firebase configuration, environment variables, demo mode, seed instructions, testing instructions, and deployment instructions.

---

# 1. Product Definition

## Product name

**Tether**

## One-line pitch

> Tether turns messy group-trip chat into one realistic, personalized, group-approved itinerary—without overwhelming friends with endless options.

## Product thesis

Group trips usually fail before they begin. Friends talk in group chats, express preferences inconsistently, defer choices, lose track of budgets, underestimate travel time, and end up with a schedule that is either empty or physically impossible.

Tether acts as an AI “third friend.” It observes an opted-in trip conversation, extracts explicit travel preferences, helps the group resolve only important decisions, recommends an itinerary that fits real travel constraints, and keeps the plan synchronized for everyone.

Tether is not a generic chatbot, a giant search list, or an automatic booking engine. It is a **collaborative decision-support system** for a constrained group-planning problem.

## Target users

A group of 2–6 friends planning a city trip, weekend getaway, or short vacation who:

- Have a rough destination, date range, and shared intent.
- Communicate informally and do not want to organize everything manually.
- Care about quality, cost, convenience, and good experiences.
- Have different tastes and transportation preferences.
- Need a final plan, not more browser tabs.

## Primary user promise

> “Tell Tether what your group wants in normal language. Tether will turn it into a realistic plan, call out what does not work, and help the group decide without the stress.”

---

# 2. Hackathon Track Alignment

## Optimization

Tether is a constrained, multi-objective itinerary-planning system.

It must optimize across:

- Group interest fit.
- Place quality and review confidence.
- Travel time and route efficiency.
- Time-window feasibility and opening hours.
- Transportation preferences.
- Budget fit.
- Group consensus.
- Low decision burden.

The application should explicitly describe this in the product UI and pitch.

### Optimization framing

Use the conceptual objective:

\[
\max_{\text{itinerary}}
\left[
\alpha \cdot \text{PreferenceFit}
+ \beta \cdot \text{PlaceQuality}
+ \gamma \cdot \text{RouteEfficiency}
+ \delta \cdot \text{GroupConsensus}
- \lambda \cdot \text{BudgetOverrun}
- \mu \cdot \text{ScheduleRisk}
- \nu \cdot \text{DecisionBurden}
\right]
\]

Subject to:

- Trip dates and daily hours.
- Stop duration.
- Opening hours.
- Travel-time buffers.
- Hard constraints.
- Group budget.
- Transport-mode availability.
- Accepted poll outcomes.

For the hackathon, implement a practical heuristic—not an integer-programming solver:

1. Extract explicit preferences and constraints.
2. Retrieve or load candidate places.
3. Filter infeasible candidates.
4. Score candidates deterministically.
5. Greedily insert the best fitting candidate.
6. Recheck travel-time and schedule conflicts.
7. Ask for a vote only when a genuine group tradeoff remains.

## Traveling

Tether creates a usable itinerary with real locations, travel legs, estimated costs, transportation choices, place-quality evidence, and schedule feasibility checks.

## Multiplayer

Tether provides live shared planning:

- Shared group trip room.
- Live chat.
- Live preference updates.
- Live polls and votes.
- Live itinerary changes.
- Live timeline updates.
- Live conflict flags and recommendations.

Use Firebase Firestore snapshot listeners for collaboration. Do not build custom sockets or CRDTs.

---

# 3. Product Principles

## 3.1 Reduce decision stress

The app must not show users a wall of options. It should guide them toward an actionable, reversible decision.

Use the **1–3–1 pattern**:

- **1 recommendation**: Tether’s best recommendation.
- **Up to 3 options total**: only when alternatives are meaningfully different.
- **1 primary action**: Accept, vote, swap, dismiss, or adjust a constraint.

## 3.2 Recommendations are transparent

Every recommendation must include at least two plain-language reasons, such as:

- “Fits your $120/day target.”
- “4.7 rating from 3,200 reviews.”
- “Eight-minute walk from your next stop.”
- “Matches your group’s request for scenic transportation.”
- “Avoids a 45-minute detour.”

## 3.3 Polls are targeted, not constant

Do not make every decision a poll.

Create a poll only when:

- Two or three viable choices have meaningful tradeoffs.
- Group preferences are visibly split.
- The chosen option materially affects budget, timing, or experience.
- A decision blocks the rest of the itinerary.

Do not create a poll when one choice is clearly superior according to confirmed group constraints and objective schedule feasibility.

## 3.4 Hard constraints beat popularity

A user’s explicit hard constraint must filter or block incompatible options. Examples:

- “I cannot do an early morning.”
- “Vegetarian only.”
- “No rides over $25.”
- “I cannot walk far.”
- “No nightlife.”

For MVP, implement an explicit `constraint` preference category and show it as a visible chip. Do not infer sensitive traits, disabilities, medical details, financial hardship, or identity attributes from vague messages.

## 3.5 AI must have bounded authority

Tether can:

- Extract preferences.
- Summarize the group’s trip brief.
- Explain tradeoffs.
- Recommend activities, routes, and plan changes.
- Raise decision cards and polls.
- Generate concise third-friend commentary.

Tether cannot:

- Book transport, hotels, activities, or restaurants.
- Spend money.
- Override hard constraints.
- Pretend uncertain inferences are facts.
- Quietly track personal location in the background.

---

# 4. MVP Scope

## Required end-to-end demo flow

Build the following flow perfectly before adding anything else:

1. Two or more users open the same seeded trip room in separate browser windows.
2. They see live group chat, shared preferences, polls, and itinerary changes.
3. A user sends a message such as: “I want great food and shopping, keep it under $120 a day, and a ferry would be fun. No early mornings.”
4. Tether extracts preferences and shows them in an editable “What Tether heard” panel.
5. Tether surfaces a transportation decision card with three options: ferry + subway, Uber XL, and rental car. It recommends one with cost, time, and experience tradeoffs.
6. Multiple users vote. The poll resolves and updates the shared itinerary.
7. A user drags a stop on the timeline, creating an impossible travel segment.
8. Tether flags the conflict visually, creates a conflict document, and posts a factual-but-friendly third-friend message.
9. A large free gap appears between two stops.
10. Tether recommends one quality, route-compatible place with cost, rating, review confidence, and a concise explanation.
11. A user accepts the recommendation; it becomes a suggested or confirmed itinerary stop for all connected users.
12. The Final Itinerary tab presents an organized day plan with costs, transport, and confirmed selections.
13. All of the above works when live provider integrations are disabled through demo mode.

## Definition of done

Do not call the MVP complete until every item below is demonstrably true:

- [ ] Two authenticated or demo users can open the same trip and observe changes in real time.
- [ ] Users can send messages and see them live.
- [ ] New user messages produce structured preference suggestions through a mock or Grok-backed extractor.
- [ ] Extracted preferences are visible, editable, confirmable, and dismissible.
- [ ] The group can participate in a poll and see votes update live.
- [ ] A poll has one marked recommendation and displays transparent tradeoffs.
- [ ] Stops can be dragged on a timeline and changes sync live.
- [ ] Consecutive stops that exceed available travel time generate a visible conflict.
- [ ] A conflict produces exactly one idempotent third-friend message per conflict state.
- [ ] Gaps above the threshold produce a route-compatible place recommendation.
- [ ] Recommendations can be accepted or dismissed.
- [ ] Budget totals update after stops and transport selections change.
- [ ] The final itinerary view renders cleanly.
- [ ] Demo mode works without live Grok, maps, routes, places, or sunset API calls.
- [ ] Firestore security rules restrict trip read/write access to trip members.
- [ ] The project has a functioning README and seed process.

---

# 5. Explicitly Out of Scope

Do not spend hackathon time on these items:

- Automatic ride-hailing bookings.
- Car-rental checkout or vehicle inventory integration.
- Flights, hotels, or payment handling.
- Scraping Google Maps, Reddit, X/Twitter, TikTok, Yelp, or any website.
- Bulk copying or permanently storing third-party review text.
- Full social-media ingestion.
- Full route optimization across multiple cities or countries.
- A full calendar product.
- Custom WebSocket synchronization.
- CRDT/operational-transform conflict resolution.
- Complex user profiles and long-term personalization.
- Background device-location tracking.
- Native mobile apps.
- More than one city in the seeded demo.

If time remains after every acceptance test passes, add the stretch features in the order given later in this specification.

---

# 6. Technical Stack

## Frontend

- React.
- Vite.
- TypeScript in strict mode.
- Tailwind CSS.
- dnd-kit for drag and drop.
- React Router.
- Firebase Web SDK.
- Mapbox GL JS for map rendering if a token is available.
- A map fallback component when no Mapbox token is available.
- Optional lightweight icon library such as Lucide React.

## Backend

- Firebase Cloud Functions v2.
- Node.js + TypeScript.
- Firebase Admin SDK.
- Firebase Firestore.
- Firebase Auth using Google Sign-In for production-ready demo flow.
- A controlled demo-user fallback if live auth setup is unavailable.

## External integrations

All providers must be implemented through server-side adapters and be replaceable by mock adapters.

- **LLM:** xAI Grok API.
- **Routing:** Google Routes API preferred, or Mapbox Directions behind an adapter.
- **Places:** Google Places API or Foursquare behind an adapter.
- **Sunset:** sunrise-sunset.org behind an adapter.

## Development quality tools

- ESLint.
- Prettier.
- TypeScript strict mode.
- Vitest for core deterministic utility tests if time permits.
- Firebase Emulator Suite support if practical.

---

# 7. Architecture

## High-level architecture

```text
React + Vite Client
  ├─ Firebase Auth
  ├─ Firestore realtime listeners
  ├─ Timeline + map + chat + polls + itinerary UI
  └─ Client writes only allowed collaborative state
          │
          ▼
Firebase Firestore
  ├─ trips
  ├─ messages
  ├─ preferences
  ├─ polls and votes
  ├─ stops
  ├─ conflicts
  ├─ recommendations
  └─ analysis jobs / event markers
          │
          ▼
Firebase Cloud Functions v2
  ├─ Message preference extraction
  ├─ Decision-card / poll creation
  ├─ Route feasibility checks
  ├─ Gap-fill scoring
  ├─ Budget aggregation
  ├─ Third-friend message generation
  ├─ Sunset suggestion, stretch only
  └─ Provider adapters, caching, idempotency
          │
          ▼
Server-only integrations
  ├─ Grok API
  ├─ Routing provider
  ├─ Places provider
  └─ Sunset provider
```

## Event architecture

Never call expensive external APIs on every intermediate drag event.

Use this safe execution model:

```text
Client completes a user action
  → Firestore document write
  → Cloud Function trigger validates event
  → Debounce or coalesce related updates
  → Compute with provider adapter or demo adapter
  → Write versioned result documents
  → Firestore listeners update every client
```

## Reliability requirements

Implement:

- **Debouncing** for stop update analysis, approximately 500–1,000 ms after final change.
- **Idempotency keys** so the same conflict or recommendation does not create duplicate messages.
- **Plan versioning** so stale asynchronous calculations cannot overwrite newer itinerary states.
- **Provider cache** keyed by route origin, route destination, mode, and a time bucket.
- **Demo mode** that uses deterministic local data.
- **Graceful fallback UI** when a provider fails.
- **Error boundaries or equivalent user-safe failure states.**

---

# 8. Data Model

Create shared TypeScript types used by client and functions. Use Firestore converters or mapping functions if helpful.

## Trip

```ts
export type TripSettings = {
  currency: string;
  budgetPerPerson: number | null;
  pace: "relaxed" | "balanced" | "packed";
  privacyMode: "chat_analysis_on" | "manual_only";
  demoMode?: boolean;
};

export type Trip = {
  id: string;
  name: string;
  destination: string;
  startDate: Date;
  endDate: Date;
  ownerId: string;
  members: string[];
  settings: TripSettings;
  activePlanVersion: number;
  createdAt: Date;
  updatedAt: Date;
};
```

## Messages

```ts
export type MessageSource = "user" | "agent";

export type TripMessage = {
  id: string;
  senderId: string | "thirdFriend";
  senderName?: string;
  text: string;
  source: MessageSource;
  createdAt: Date;
  relatedStopId?: string | null;
  relatedPollId?: string | null;
  idempotencyKey?: string | null;
  extractedIntentStatus?: "pending" | "processed" | "skipped" | "failed";
};
```

## Preferences

```ts
export type PreferenceCategory =
  | "interest"
  | "budget"
  | "transport"
  | "constraint"
  | "pace";

export type PreferenceStatus = "suggested" | "confirmed" | "dismissed";

export type TripPreference = {
  id: string;
  category: PreferenceCategory;
  value: string | number | boolean;
  label: string;
  strength: number;
  confidence?: number;
  sourceMessageId?: string | null;
  proposedBy: string | "thirdFriend";
  confirmedBy: string[];
  status: PreferenceStatus;
  createdAt: Date;
  updatedAt: Date;
};
```

## Polls

```ts
export type PollCategory = "transport" | "activity" | "meal" | "budget";

export type DecisionImpact = {
  budget: "lower" | "neutral" | "higher";
  schedule: "saves_time" | "neutral" | "adds_time";
  experience: string;
};

export type PollOption = {
  id: string;
  title: string;
  subtitle?: string;
  costPerPerson?: number | null;
  durationMinutes?: number | null;
  impact: DecisionImpact;
  rationale: string[];
  isBlocked?: boolean;
  blockReason?: string | null;
};

export type TripPoll = {
  id: string;
  question: string;
  category: PollCategory;
  options: PollOption[];
  recommendedOptionId: string;
  deadline: Date | null;
  status: "open" | "resolved" | "expired";
  resolutionOptionId?: string | null;
  createdBy: string | "thirdFriend";
  createdAt: Date;
};

export type PollVote = {
  uid: string;
  optionId: string;
  updatedAt: Date;
};
```

## Places and stops

```ts
export type StopCategory = "activity" | "meal" | "transport" | "suggestion";
export type StopStatus = "suggested" | "proposed" | "confirmed" | "rejected";

export type PlaceQuality = {
  provider: "mock" | "google" | "foursquare" | "manual";
  rating?: number | null;
  reviewCount?: number | null;
  reviewConfidence?: number | null;
  qualityScore: number;
  priceLevel?: number | null;
  providerAttribution?: string | null;
  providerUrl?: string | null;
};

export type TransportLeg = {
  mode: "walk" | "transit" | "uber" | "rental_car" | "bike" | "ferry" | "other";
  label: string;
  durationMinutes: number;
  estimatedCostPerPerson: number | null;
  distanceMeters?: number | null;
  reliability?: "high" | "medium" | "low";
  scenic?: boolean;
};

export type TripStop = {
  id: string;
  placeId: string;
  name: string;
  category: StopCategory;
  lat: number;
  lng: number;
  day: number;
  startTime: Date;
  endTime: Date;
  estimatedCostPerPerson: number | null;
  transportFromPrevious: TransportLeg | null;
  quality: PlaceQuality;
  fitReasons: string[];
  status: StopStatus;
  createdBy: string | "thirdFriend";
  planVersion: number;
  createdAt: Date;
  updatedAt: Date;
};
```

## Conflicts

```ts
export type ConflictType =
  | "travel_time"
  | "opening_hours"
  | "budget"
  | "reservation"
  | "preference";

export type ConflictSeverity = "info" | "warning" | "blocking";

export type TripConflict = {
  id: string;
  type: ConflictType;
  severity: ConflictSeverity;
  affectedStopIds: string[];
  travelTimeMinutes?: number | null;
  availableGapMinutes?: number | null;
  estimatedOverrunMinutes?: number | null;
  explanation: string;
  suggestedFixes: Array<{
    id: string;
    label: string;
    action: "move_stop" | "change_transport" | "swap_stop" | "remove_stop";
    payload?: Record<string, unknown>;
  }>;
  idempotencyKey: string;
  resolved: boolean;
  planVersion: number;
  createdAt: Date;
  updatedAt: Date;
};
```

## Recommendations

```ts
export type RecommendationType =
  | "gap_fill"
  | "route_choice"
  | "sunset"
  | "swap"
  | "budget_alert";

export type TripRecommendation = {
  id: string;
  type: RecommendationType;
  proposedStopIds: string[];
  recommendation: Record<string, unknown>;
  explanation: string[];
  relatedStopIds: string[];
  idempotencyKey: string;
  createdAt: Date;
  expiresAt?: Date | null;
  status: "active" | "accepted" | "dismissed";
  planVersion: number;
};
```

## Optional planning-analysis document

Use a single lightweight document for UI summaries rather than forcing the client to recompute all aggregates:

```ts
export type TripAnalysis = {
  planVersion: number;
  budget: {
    estimatedTotal: number;
    estimatedPerPerson: number;
    targetPerPerson: number | null;
    status: "under" | "near_limit" | "over" | "unknown";
  };
  feasibility: {
    conflictCount: number;
    blockingConflictCount: number;
    score: number;
  };
  preferenceSummary: string[];
  unresolvedDecisionCount: number;
  updatedAt: Date;
};
```

---

# 9. Firestore Structure

```text
trips/{tripId}
trips/{tripId}/messages/{messageId}
trips/{tripId}/preferences/{preferenceId}
trips/{tripId}/polls/{pollId}
trips/{tripId}/polls/{pollId}/votes/{uid}
trips/{tripId}/stops/{stopId}
trips/{tripId}/conflicts/{conflictId}
trips/{tripId}/recommendations/{recommendationId}
trips/{tripId}/analysis/current
trips/{tripId}/events/{eventId}                  # optional idempotency / workflow audit
routeCache/{cacheKey}                            # server-managed only
```

## Firestore security rules

Implement secure starter rules:

- Unauthenticated users cannot access trip data.
- Authenticated users may read a trip only if their UID appears in `trip.members`.
- Authenticated users may create messages only in trips where they are a member.
- Authenticated users may vote only for themselves.
- Authenticated users may update stops only in trips where they are members.
- Users cannot directly write privileged conflict, recommendation, or server-generated agent-message records.
- Cloud Functions use Admin SDK and bypass client restrictions.

Use server-side validation for any action that could otherwise spoof an agent message, a vote for another user, a recommendation, or a conflict resolution.

---

# 10. Frontend Requirements

## Primary route structure

```text
/
/login
/trip/:tripId
```

Optional:

```text
/demo
```

The demo route may redirect to or initialize the seeded trip.

## Primary trip-room layout

Desktop layout:

```text
┌────────────────────┬───────────────────────────────────────────────┬─────────────────────┐
│ Left sidebar       │ Main workspace                                │ Tether panel        │
│                    │                                               │                     │
│ Trip identity      │ Tabs: Chat | Plan | Final itinerary           │ What Tether heard   │
│ Members            │                                               │ Current suggestion  │
│ Budget meter       │ Chat OR timeline/map OR final plan            │ Decision inbox      │
│ Constraints        │                                               │                     │
│ Decision count     │                                               │                     │
└────────────────────┴───────────────────────────────────────────────┴─────────────────────┘
```

On smaller screens, collapse sidebars into drawers or stacked sections. Maintain usability but optimize the hackathon demo for desktop/laptop.

## Required screens and components

### 10.1 Login screen

- Brand name and concise product positioning.
- Google Sign-In button when configured.
- Demo mode button when enabled.
- Privacy statement: “Tether analyzes messages in this trip room only when the group enables planning analysis.”

### 10.2 Trip shell

Required components:

- `TripHeader`
- `MemberAvatars`
- `BudgetMeter`
- `ConstraintChipList`
- `DecisionInboxBadge`
- `TripTabs`
- `TetherSidePanel`

### 10.3 Chat tab

Required components:

- `ChatFeed`
- `ChatMessage`
- `ThirdFriendMessage`
- `ChatComposer`
- `PrivacyModeNotice`
- `PreferenceExtractionPreview`

Behavior:

- User messages write to Firestore.
- Agent messages render distinctly with an AI avatar and the Tether name.
- New agent messages must be concise. Avoid large paragraphs.
- Message composer supports Enter to send and Shift+Enter for newline.
- Show processing indicator only while an analysis request is pending.
- If privacy mode is manual-only, show a clear message that Tether will not analyze chat automatically.

### 10.4 “What Tether heard” panel

Show confirmed and suggested preferences in sections:

- Interests.
- Budget.
- Transport.
- Pace.
- Constraints.

Each preference card/chip must support:

- Confirm.
- Dismiss.
- Edit where practical.
- Source indicator such as “From Alex’s message.”
- Confidence indicator only for uncertain suggestions, phrased naturally: “Tether is not fully sure.”

### 10.5 Decision cards and polls

Required components:

- `DecisionCard`
- `PollCard`
- `PollOptionRow`
- `VoteSummary`
- `PollResolutionBanner`

Each poll option must show:

- Title.
- Estimated cost/person.
- Estimated duration.
- A time/budget/experience tradeoff label.
- One or two reasons.
- Vote count.
- Recommended badge for exactly one option.

Do not display more than three options.

### 10.6 Plan tab

Required components:

- `TripTimeline`
- `TimelineDayColumn`
- `DraggableStopCard`
- `TransportLegRow`
- `MapPanel`
- `ConflictBanner`
- `RecommendationCard`
- `PlanEmptyState`

Timeline behavior:

- Render stops sorted by time per day.
- Use dnd-kit to support moving a stop into another time slot/day.
- On drag completion, write updated time/day to Firestore.
- Use optimistic UI carefully; reconcile with Firestore snapshot results.
- Display conflict status on cards.
- Show travel leg information between consecutive stops.
- Show recommended suggested stops with clear accept/dismiss actions.

### 10.7 Map panel

- Show markers for itinerary stops.
- Use distinct marker styles for confirmed, proposed, suggested, conflict, and selected stops.
- Draw a simple route line if available, otherwise draw an ordered line between stops.
- Clicking a marker selects the matching timeline card.
- If Mapbox is unavailable, render a clean fallback map-like route summary with city coordinates and ordered stop cards. The product must still work in demo mode.

### 10.8 Final itinerary tab

Required components:

- `FinalItineraryView`
- `DayItinerarySection`
- `FinalStopRow`
- `TripCostSummary`
- `UnresolvedItemsBanner`

Display:

- Day-by-day confirmed itinerary.
- Stop times.
- Transport between stops.
- Estimated cost per person.
- Quality/rating indicators where appropriate.
- Total projected cost.
- Warnings if unresolved polls or conflicts remain.
- A concise AI-generated or template-based summary of why the itinerary fits the group.

---

# 11. Design System

## Design direction

The interface should feel calm, modern, minimal, collaborative, and intelligently guided. It should not feel like a cluttered travel marketplace or a generic chatbot.

The visual style is a dark theme with blue and white accents.

## Color tokens

```css
:root {
  --bg: #07111F;
  --surface: #0D1B2A;
  --surface-hover: #12263A;
  --surface-elevated: #102235;
  --border: #1D3850;
  --text-primary: #F5F9FF;
  --text-secondary: #A9BED2;
  --text-muted: #6F89A2;
  --primary: #4DA3FF;
  --primary-hover: #72B8FF;
  --primary-strong: #1976D2;
  --primary-soft: #163A5C;
  --success: #49D18A;
  --warning: #F6C85F;
  --danger: #FF6B7A;
  --danger-soft: #412232;
}
```

## Typography and spacing

- Use a clean sans-serif system stack or an easy-to-load Google font if desired.
- Use generous whitespace.
- Use 12–16px card radius.
- Keep cards compact.
- Avoid large hero text after login.
- Use clear hierarchy: heading, summary, key number, action.
- Use short labels and plain language.

## Interaction rules

- One visually dominant CTA per card.
- Use green/yellow/red only for operational state, not decoration.
- Every non-obvious icon has a tooltip and accessible label.
- Show skeleton loaders instead of layout jumps.
- Animate small state changes gently; do not add distracting motion.
- Use toast notifications sparingly. Critical changes should be visible in context, not only in a toast.

## Status language

Use calm, human language:

- “Ready” rather than “Valid.”
- “Needs adjustment” rather than “Error.”
- “Budget is getting tight” rather than “Budget failure.”
- “Tether suggests” rather than “AI has decided.”
- “Review before locking” rather than “Action required.”

---

# 12. Backend Functions

All functions must be in `/functions` and written in TypeScript.

## 12.1 `extractPreferencesOnMessageWrite`

### Trigger

Trigger when a new message document is created under:

```text
trips/{tripId}/messages/{messageId}
```

### Rules

- Ignore messages where `source === "agent"`.
- Ignore when trip `privacyMode === "manual_only"`.
- Prevent duplicate processing using message status and idempotency/event records.
- In demo mode, use a deterministic mock extractor.
- In real mode, call Grok through the server-side LLM adapter.
- Validate returned JSON against a runtime schema such as Zod.
- For each extracted preference, create a `suggested` preference document.
- Do not automatically make uncertain extraction a confirmed hard constraint.
- Write an optional concise agent message only when useful, for example: “I heard that a ferry is a preference and early mornings are off the table—does that sound right?”

### Structured output schema

```ts
export type ExtractedIntent = {
  intents: Array<{
    category: "interest" | "budget" | "transport" | "constraint" | "pace";
    value: string | number | boolean;
    label: string;
    sentiment: "prefer" | "avoid" | "require" | "uncertain";
    confidence: number;
    sourceQuote: string;
  }>;
  needsClarification: boolean;
  clarificationQuestion?: string;
};
```

### Prompt rules for Grok

Use a compact, explicit system prompt:

```text
You are Tether’s preference-extraction engine for an opted-in group trip room.
Extract only travel-planning preferences that are explicit or strongly implied in the message.
Return valid JSON matching the supplied schema and nothing else.
Do not infer sensitive traits, identity, health information, disability, finances beyond an explicitly stated budget, or personal location.
Treat ambiguous statements as uncertain. Use a concise clarification question only when it would materially improve the itinerary.
```

## 12.2 `checkNeighborConflicts`

### Trigger

Trigger when a trip stop is created, updated, or deleted.

### Algorithm

1. Load all same-day active stops for the affected day.
2. Sort them by `startTime`.
3. Identify only the pairs adjacent to the changed stop. Do not recompute every pair unless needed after deletion or major reorder.
4. For each adjacent pair:
   - Request route duration for the selected or default mode.
   - Calculate:

\[
\text{availableGapMinutes} = \text{next.startTime} - \text{previous.endTime}
\]

   - Add a configurable transition buffer, default 10 minutes.
   - If travel duration plus buffer exceeds available gap, create or update a travel-time conflict.
5. Calculate severity based on overrun:
   - `info`: within buffer but tight.
   - `warning`: 1–20 minutes over.
   - `blocking`: more than 20 minutes over or otherwise impossible.
6. Generate exactly one idempotent third-friend message for each unresolved conflict state.
7. Resolve or delete stale conflicts when the schedule becomes feasible.
8. Update analysis summary.

### Conflict message examples

- “Quick reality check: getting from the Met to dinner needs about 34 minutes, but this schedule leaves 12. I’d move dinner later or swap the route.”
- “This leg is technically possible, but it leaves almost no buffer. I’d give yourselves 10 more minutes.”

## 12.3 `generateGapFillRecommendation`

### Trigger

Run after a stop update or as part of the stop-analysis pipeline.

### Algorithm

1. Identify consecutive same-day stops.
2. Estimate travel time between them.
3. Calculate spare time:

\[
\text{spareTime} = (\text{next.startTime} - \text{previous.endTime}) - \text{travelTime} - \text{buffer}
\]

4. If spare time is less than 45 minutes, do nothing.
5. Query place candidates using the places provider adapter, or static demo data.
6. Use midpoint or route-compatible geography to keep detour low.
7. Filter candidates based on:
   - Open/available at the relevant time if data exists.
   - Price compatibility.
   - Quality threshold.
   - Category fit.
   - Route detour budget.
   - Hard constraints.
8. Compute score:

\[
\text{score} = 0.45 \cdot \text{quality}
+ 0.25 \cdot \text{routeEfficiency}
+ 0.15 \cdot \text{reviewConfidence}
+ 0.15 \cdot \text{groupPreferenceFit}
\]

9. Create one active recommendation with up to two alternatives only when they offer genuinely distinct tradeoffs.
10. Do **not** insert the stop automatically. Let a user accept it.
11. Create an idempotent third-friend message explaining the recommendation.

### Recommendation UI content

Every gap-fill recommendation must show:

- Name.
- Category.
- Rating and review count if available.
- Estimated spend per person.
- Estimated detour or walk time.
- Why it fits.
- Accept and dismiss buttons.

### Example message

> “You have about 90 free minutes between the ferry and dinner. I found Chelsea Market: well-rated, food-friendly, and only a 6-minute detour from your route.”

## 12.4 `createDecisionPoll`

### Goal

Convert high-impact, unresolved tradeoffs into compact polls.

### Trigger conditions

Create a poll only when:

- Multiple viable transportation choices exist with materially different time/cost/experience outcomes.
- Multiple candidate activities score closely.
- Members have conflicting confirmed preferences.
- A selection blocks itinerary finalization.

### Poll requirements

- Maximum three options.
- One `recommendedOptionId`.
- Every option includes time, cost, experience impact, and rationale.
- Allow exactly one vote per user, updatable until resolution.
- Resolve MVP polls via simple majority among current members.
- If tied at deadline, choose the recommended option only if no hard constraint blocks it; otherwise mark unresolved.
- Make poll resolution visible and write a concise agent explanation.

## 12.5 `calculateBudgetSummary`

### Goal

Calculate a transparent projected trip cost.

### Inputs

- Confirmed/proposed/suggested stop costs.
- Transport-leg costs.
- Group size.
- Trip budget per person.

### Output

- Estimated total group cost.
- Estimated per-person cost.
- Budget target.
- Budget status:
  - `under`
  - `near_limit` at 90% or more of target
  - `over`
  - `unknown`

### Requirements

- Use ordinary deterministic TypeScript arithmetic, never an LLM.
- Mark all values as estimates.
- Make currency configurable, default USD.
- Include a short recommended correction when over budget, such as: “Swapping the Uber leg to ferry + subway saves about $13/person.”

## 12.6 `generateThirdFriendMessage`

### MVP behavior

Use deterministic templates stored in code. Randomize from a small pool only if idempotency is preserved.

### Optional Grok behavior

If `USE_GROK_COMMENTARY=true`, call Grok after facts have been computed. Pass only minimal necessary event context. Require one short message with no fabricated facts.

System prompt:

```text
You are Tether, a warm, concise, slightly witty travel-planning friend.
Use only the facts supplied in the event context. Do not invent ratings, prices, route times, availability, or user preferences.
Keep messages under 45 words. Give a practical next step. Avoid sarcasm directed at a user.
```

## 12.7 `suggestSunsetSpot` — stretch only

Do not implement until the MVP checklist is complete.

When a dinner stop is added:

1. Obtain local sunset time via `SunsetProvider`.
2. If sunset occurs 15–90 minutes before dinner, search for a nearby scenic candidate.
3. Create a suggested stop before dinner if it fits timing and route constraints.
4. Do not auto-add it.

---

# 13. Provider Adapters

Create provider interfaces in a shared server-side module. All real providers must have matching mock implementations.

## 13.1 Routing provider

```ts
export type TravelMode =
  | "walk"
  | "transit"
  | "uber"
  | "rental_car"
  | "bike"
  | "ferry"
  | "other";

export type RouteRequest = {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  mode: TravelMode;
  departureTime?: Date;
};

export type RouteResult = {
  durationMinutes: number;
  distanceMeters?: number;
  estimatedCostPerPerson?: number | null;
  reliability: "high" | "medium" | "low";
  routePolyline?: string | null;
  provider: "mock" | "google_routes" | "mapbox";
};

export interface RoutingProvider {
  getTravelTime(request: RouteRequest): Promise<RouteResult>;
}
```

### Requirements

- Prefer Google Routes API Compute Routes / Compute Route Matrix if real integration is enabled.
- Keep API use server-side.
- Cache results by coordinates, mode, and departure-time bucket.
- Implement deterministic NYC demo routes in `MockRoutingProvider`.
- Do not imply Uber price quotes are live. Use “estimated rideshare cost” if mocked or modeled.

## 13.2 Places provider

```ts
export type PlaceCandidate = {
  placeId: string;
  name: string;
  categories: string[];
  lat: number;
  lng: number;
  rating?: number | null;
  reviewCount?: number | null;
  priceLevel?: number | null;
  estimatedCostPerPerson?: number | null;
  openAtRequestedTime?: boolean | null;
  providerAttribution?: string | null;
  providerUrl?: string | null;
  imageUrl?: string | null;
};

export type PlaceSearchRequest = {
  query?: string;
  center: { lat: number; lng: number };
  categories: string[];
  radiusMeters: number;
  requestedTime?: Date;
  maxPriceLevel?: number | null;
  hardConstraints: string[];
};

export interface PlacesProvider {
  searchCandidates(request: PlaceSearchRequest): Promise<PlaceCandidate[]>;
  getPlace(placeId: string): Promise<PlaceCandidate | null>;
}
```

### Place quality rules

- Use official provider metadata when available.
- Do not scrape websites or store prohibited review data.
- Store only what is needed for the trip and provider-policy-compliant display.
- Show attribution and provider link when required by the provider.
- Use rating plus review count, not a rating alone.
- Cap review-count influence so very large chain businesses do not automatically dominate.

## 13.3 Sunset provider

```ts
export interface SunsetProvider {
  getSunset(lat: number, lng: number, date: Date): Promise<Date | null>;
}
```

Implement a mock response for demo mode.

## 13.4 LLM provider

```ts
export interface LlmProvider {
  extractPreferences(input: {
    message: string;
    existingPreferences: TripPreference[];
  }): Promise<ExtractedIntent>;

  generateCommentary?(input: {
    eventType: string;
    facts: Record<string, unknown>;
  }): Promise<string>;
}
```

### LLM requirements

- Server only.
- Feature flag for mock mode.
- Runtime schema validation for structured output.
- Retry only a small number of times on safe transient failure.
- Fall back to deterministic templates and mock extraction.
- Log errors without logging private chat content unnecessarily.
- Put a simple usage guard in place to preserve the $25 Grok budget.

---

# 14. Routing, Transportation, and Cost Logic

Transportation is a first-class planning decision.

## Supported modes

For MVP:

- Walking.
- Public transit.
- Estimated Uber/rideshare.
- Rental car.
- Bicycle.
- Ferry.
- Other custom mode.

## Chat-to-transport extraction examples

Messages may imply transport preferences:

- “Let’s Uber.”
- “Can we take a ferry?”
- “I do not want to drive.”
- “We should rent a car.”
- “Biking could be fun.”
- “I cannot walk that far.”

Store them visibly as editable preference chips.

## Transportation scoring

For each potential leg and mode, compute:

\[
\text{legScore} =
 w_t \cdot \text{timeFit}
+ w_c \cdot \text{costFit}
+ w_p \cdot \text{preferenceMatch}
+ w_r \cdot \text{reliability}
+ w_e \cdot \text{experienceValue}
\]

Suggested MVP weights:

```ts
const TRANSPORT_WEIGHTS = {
  timeFit: 0.35,
  costFit: 0.25,
  preferenceMatch: 0.20,
  reliability: 0.10,
  experienceValue: 0.10,
};
```

Definitions:

- `timeFit`: Does the mode preserve the itinerary and buffers?
- `costFit`: Does it stay within group budget?
- `preferenceMatch`: Does it match confirmed group desires?
- `reliability`: Is it reasonably dependable for the schedule?
- `experienceValue`: Is it scenic, novel, or desired by the group?

## Transport decision-card example

```text
How should the group get from Lower Manhattan to Brooklyn?

Recommended: Ferry + subway
$14/person · 48 min · Scenic and budget-friendly
Matches the group’s ferry preference and keeps dinner on time.

Alternative: Uber XL
$27/person · 35 min · Fastest
Saves 13 minutes but raises the day’s projected cost.

Alternative: Rental car
$41/person · 50 min · Flexible
Parking and pickup reduce its overall value for this route.
```

---

# 15. Place Quality and Review Strategy

## Important constraint

Do not implement “scraping reviews.” Do not scrape Google Maps, Reddit, X/Twitter, Yelp, TikTok, or other platforms.

Use official or licensed provider APIs and policy-compliant metadata. For the hackathon demo, use a carefully constructed static place dataset with clearly labeled mock quality data.

## Tether Fit Score

Compute a transparent recommendation score:

\[
Q(p) = 0.45R + 0.25V + 0.15S + 0.15F
\]

Where:

- `R`: normalized provider rating.
- `V`: review-volume confidence, capped.
- `S`: permitted sentiment/community signal, optional; use `0` or a neutral default in MVP if unavailable.
- `F`: fit with group interests, budget, timing, and route.

For the actual gap-fill selection, combine quality score with route compatibility as defined in Section 12.3.

## UI requirements for quality

Display quality transparently:

```text
4.7 / 5 · 3,200 reviews
Tether Fit: 91 / 100
Why it fits: highly rated, food-forward, and six minutes from your route.
```

Do not say “best restaurant in New York” or make unverifiable superlative claims.

---

# 16. Grok API Integration

## Why Grok is used

Grok should add value where unstructured language needs to become structured planning context, and where mechanical itinerary output needs a warm human explanation.

Use Grok for:

1. Preference extraction from opted-in chat.
2. Compact trip brief summaries.
3. Clarification-question generation.
4. Decision-card natural-language rationale.
5. Optional third-friend commentary.
6. Optional final itinerary summary.

Do not use Grok for:

- Route time.
- Cost arithmetic.
- Poll counting.
- Authorization.
- Provider ranking without deterministic scoring.
- Real-time high-frequency updates during dragging.

## Cost controls

- Use mock extraction in demo mode.
- Do not submit the whole chat history to Grok for each message.
- Submit the new message plus a concise structured preference summary only.
- Cap response length.
- Require structured JSON where appropriate.
- Cache/reuse summaries when input has not changed.
- Add `USE_MOCK_AI` and `USE_GROK_COMMENTARY` flags.
- Show a graceful fallback if the API is unavailable.

## Environment variables

```bash
GROK_API_KEY=
USE_MOCK_AI=true
USE_GROK_COMMENTARY=false
```

---

# 17. Privacy and Consent UX

Tether processes group-chat text for travel planning only after explicit acknowledgment.

## Required onboarding copy

Show concise, clear consent language:

> “When planning analysis is enabled, Tether reads messages in this trip room to identify travel preferences and generate recommendations. You can review, edit, or delete what Tether extracts. Tether does not use this room for unrelated tracking.”

## Required controls

- Trip setting: “Analyze chat for planning” on/off.
- Visible privacy mode indicator in the trip room.
- Editable extracted preferences.
- Ability to dismiss an extracted preference.
- Optional “Do not analyze this message” control if feasible.
- Delete trip data action in settings or clear documentation of the implementation path.
- Do not collect passive GPS/background location.
- Do not infer sensitive personal information.

## Data minimization

Store only what the product needs:

- Account UID/basic profile for collaboration.
- Trip membership.
- Messages in the trip room.
- Preferences extracted from those messages.
- Itinerary data.
- Polls and votes.
- Minimal provider data needed to display itinerary recommendations.

Do not log full chat text in Cloud Function logs. Log event IDs, status, timing, and non-sensitive diagnostics only.

---

# 18. Demo Mode and Seed Data

## Requirement

The entire demo must work without internet-dependent provider success.

Implement:

```bash
DEMO_MODE=true
USE_MOCK_AI=true
USE_MOCK_PROVIDERS=true
```

## Seed trip

Create a seed script that creates a trip named:

```text
NYC Weekend
```

### Seed members

- Alex.
- Sam.
- Jordan.
- Taylor.

Use actual Firebase Auth IDs in real setup or stable demo IDs in demo mode.

### Seed preferences/messages

Pre-seed messages representing:

- Interest in great food.
- Interest in shopping.
- Interest in a museum.
- Daily target budget of around $120 per person.
- Interest in a ferry/scenic ride.
- No early mornings.
- A preference conflict about Uber versus a cheaper scenic transport choice.

### Seed itinerary data

Include:

- A morning activity.
- A museum.
- A distant dinner reservation.
- One impossible travel-time arrangement that demonstrates conflict detection.
- A 90–120 minute gap suitable for a gap-fill recommendation.
- A suggested quality stop, such as a market, café, museum, or shopping destination, with mock rating/review metadata.
- A transport poll with ferry + subway, Uber XL, and rental car.
- Budget estimates that make the budget meter visually meaningful.

### Seed provider fixtures

Create predictable mock objects for:

- Travel durations across relevant stops.
- Estimated transport costs.
- Place candidates with ratings, review counts, categories, price levels, and locations.
- Sunset time if stretch feature is built.

### Demo UI indicator

When demo mode is enabled, show a subtle badge:

```text
Demo data mode
```

Do not hide it. This builds judge trust while preserving the demo’s reliability.

---

# 19. File and Folder Structure

Use a clear structure similar to this:

```text
/
├─ README.md
├─ package.json
├─ vite.config.ts
├─ tailwind.config.ts
├─ tsconfig.json
├─ .env.example
├─ firestore.rules
├─ firestore.indexes.json
├─ firebase.json
├─ src/
│  ├─ main.tsx
│  ├─ App.tsx
│  ├─ routes/
│  │  ├─ LoginPage.tsx
│  │  ├─ TripPage.tsx
│  │  └─ DemoPage.tsx
│  ├─ components/
│  │  ├─ layout/
│  │  ├─ chat/
│  │  ├─ preferences/
│  │  ├─ polls/
│  │  ├─ timeline/
│  │  ├─ map/
│  │  ├─ recommendations/
│  │  ├─ budget/
│  │  └─ ui/
│  ├─ hooks/
│  │  ├─ useTrip.ts
│  │  ├─ useTripMessages.ts
│  │  ├─ useTripStops.ts
│  │  ├─ useTripPreferences.ts
│  │  ├─ useTripPolls.ts
│  │  └─ useTripAnalysis.ts
│  ├─ lib/
│  │  ├─ firebase.ts
│  │  ├─ firestore.ts
│  │  ├─ demoMode.ts
│  │  ├─ format.ts
│  │  └─ scoring.ts
│  ├─ types/
│  │  └─ trip.ts
│  ├─ data/
│  │  └─ mockTripData.ts
│  └─ styles/
│     └─ globals.css
├─ functions/
│  ├─ package.json
│  └─ src/
│     ├─ index.ts
│     ├─ config.ts
│     ├─ types/
│     ├─ triggers/
│     │  ├─ extractPreferencesOnMessageWrite.ts
│     │  ├─ checkNeighborConflicts.ts
│     │  ├─ generateGapFillRecommendation.ts
│     │  ├─ createDecisionPoll.ts
│     │  └─ calculateBudgetSummary.ts
│     ├─ services/
│     │  ├─ llm/
│     │  ├─ routing/
│     │  ├─ places/
│     │  ├─ sunset/
│     │  ├─ cache/
│     │  ├─ commentary/
│     │  └─ analysis/
│     ├─ prompts/
│     │  └─ tetherPrompts.ts
│     ├─ utils/
│     │  ├─ idempotency.ts
│     │  ├─ dateTime.ts
│     │  └─ validation.ts
│     └─ seed/
│        └─ seedNycWeekend.ts
└─ shared/
   └─ tripTypes.ts
```

If using a monorepo arrangement becomes cumbersome, keep types duplicated only temporarily and document the intended source of truth. Prefer a shared package or path alias if feasible.

---

# 20. Frontend State and Firestore Listeners

Implement focused hooks rather than one huge global state object.

Suggested hooks:

```ts
useAuth();
useTrip(tripId);
useTripMessages(tripId);
useTripPreferences(tripId);
useTripPolls(tripId);
useTripStops(tripId);
useTripConflicts(tripId);
useTripRecommendations(tripId);
useTripAnalysis(tripId);
```

## Listener rules

- Subscribe only to data the active UI needs.
- Order messages by `createdAt`.
- Order stops by `day` and `startTime`.
- Unsubscribe cleanly on unmount.
- Handle pending timestamps safely.
- Avoid client-side writes that race with Cloud Function ownership.
- Use optimistic updates only for direct user actions such as sending messages, dragging stops, voting, or accepting recommendations.

---

# 21. Scoring Functions

Place deterministic scoring logic in reusable utility modules with testable pure functions.

## 21.1 Quality score

```ts
export function getQualityScore(input: {
  rating?: number | null;
  reviewCount?: number | null;
  preferenceFit: number;
  sentimentSignal?: number | null;
}): number {
  // Return 0–100.
}
```

Suggested behavior:

- Normalize rating onto 0–100.
- Use logarithmic review-volume confidence.
- Use a neutral default sentiment signal where none is available.
- Blend in preference fit.
- Avoid allowing review count alone to dominate.

## 21.2 Route efficiency score

```ts
export function getRouteEfficiencyScore(input: {
  detourMinutes: number;
  spareTimeMinutes: number;
}): number {
  // Return 0–100, strongly penalizing detours that consume most free time.
}
```

## 21.3 Preference fit score

```ts
export function getPreferenceFitScore(input: {
  categories: string[];
  confirmedPreferences: TripPreference[];
  estimatedCostPerPerson?: number | null;
  budgetPerPerson?: number | null;
  startTime?: Date;
}): number {
  // Return 0–100.
}
```

Rules:

- Reward matching confirmed interests.
- Penalize conflicts with confirmed avoidances and constraints.
- Penalize expensive options when budget is strict.
- Penalize early activities when no-early-morning is confirmed.

## 21.4 Feasibility score

```ts
export function getFeasibilityScore(conflicts: TripConflict[]): number {
  // Start at 100; apply severity-weighted deductions.
}
```

---

# 22. User Actions and Write Boundaries

## Client-permitted writes

Authenticated trip members may:

- Send their own user messages.
- Confirm, dismiss, or edit their own/group-visible preference states according to product rules.
- Vote for themselves.
- Drag/update allowed itinerary stops.
- Accept or dismiss recommendations.
- Create a trip if that flow is built.

## Server-owned writes

Only Cloud Functions should write:

- Agent messages.
- Extracted preference suggestions unless manually created by a user.
- Conflicts.
- Recommendation generation.
- Analysis summaries.
- Provider-cached results.
- Poll auto-resolution.

## Recommendation acceptance flow

When the user clicks **Accept**:

1. Mark recommendation `status: "accepted"`.
2. Create a new `TripStop` using the recommendation data.
3. Assign `status: "suggested"` or `"proposed"` depending on the UX decision.
4. Increment `activePlanVersion` via transaction or carefully coordinated server logic.
5. Trigger conflict and budget analysis.
6. Post a single agent message: “Added X to the plan. It keeps the route within your available gap.”

---

# 23. Testing and QA

## Manual test checklist

Create a `TESTING.md` or README section with this checklist:

### Realtime

- Open the same trip in two browser windows.
- Send a message in window A; verify it appears in window B.
- Vote in window B; verify vote counts update in window A.
- Drag a stop in window A; verify the timeline updates in window B.

### Preference extraction

- Send a message about food, shopping, ferry, budget, and no early mornings.
- Verify relevant preferences appear.
- Verify suggested preferences can be confirmed and dismissed.
- Verify manual-only privacy mode prevents automatic extraction.

### Polls

- Verify exactly one recommendation badge appears.
- Verify each option has cost/time/experience information.
- Verify a user can change their vote.
- Verify resolution behavior works for majority and tie cases.

### Conflicts

- Create an impossible consecutive-stop arrangement.
- Verify conflict card, timeline marker, and agent message appear.
- Fix it.
- Verify the conflict resolves or disappears and no duplicate message is created.

### Gap filling

- Create a gap longer than 45 minutes.
- Verify a recommendation appears.
- Accept it.
- Verify the stop appears and budget/feasibility update.
- Dismiss it.
- Verify it is no longer shown as active.

### Demo reliability

- Enable demo mode.
- Verify the core demo works with provider API keys removed/unavailable.
- Verify no UI crashes occur.

### Security

- Verify a non-member cannot read a trip by URL.
- Verify a client cannot directly write agent messages, conflicts, or recommendations.
- Verify a user cannot write a vote under another UID.

## Unit tests if time permits

Prioritize pure-function tests for:

- Gap calculation.
- Conflict severity.
- Budget status.
- Quality score.
- Preference fit score.
- Route efficiency score.
- Poll resolution logic.
- Idempotency-key generation.

---

# 24. Performance Requirements

- Avoid repeatedly fetching route/place data when a card is dragged several times.
- Debounce analysis after drag completion.
- Use Firestore query limits and indexes where necessary.
- Render timeline efficiently; seeded demo will be small, so do not over-engineer virtualization.
- Memoize expensive frontend derived calculations where useful.
- Do not execute LLM calls in the browser.
- Do not send entire chat history on every LLM call.
- Use compact agent responses.

---

# 25. Error Handling

Every integration must fail gracefully.

## If Grok fails

- Use mock extractor or deterministic keyword extraction.
- Display a neutral message: “Tether could not analyze that message right now. You can add preferences manually.”

## If routing fails

- Use cached/mock travel duration if available.
- Show: “Travel estimate is temporarily unavailable; this leg is not fully verified.”
- Do not falsely mark the route as feasible.

## If places search fails

- Use seeded/demo candidates when demo mode is on.
- Otherwise show: “Tether could not find a route-compatible suggestion right now.”

## If Firestore is offline

- Show an offline status badge.
- Preserve local user feedback but make pending-sync state visible.

## If map token is missing

- Render the fallback route panel.
- The timeline and planning flows must remain usable.

---

# 26. Build Phases

## Phase 0 — Project scaffolding

Deliverables:

- Vite React TypeScript app.
- Tailwind configured.
- Firebase configured.
- Functions folder initialized.
- Shared types in place.
- Firestore security rules drafted.
- `.env.example` written.
- Demo mode constants created.
- Dark design tokens implemented.

## Phase 1 — Collaborative shell

Deliverables:

- Login/demo entry.
- Trip shell layout.
- Firestore trip load.
- Realtime messages.
- Realtime stops.
- Basic chat composer.
- Left and right side panels.
- Seeded NYC Weekend data.
- Two-window real-time proof.

Stop and verify this phase before moving on.

## Phase 2 — Decisions and preference extraction

Deliverables:

- Preference data model and panel.
- Mock preference extraction.
- Grok adapter scaffold with feature flags.
- Transport preference chips.
- Poll card and voting.
- Poll resolution.
- Decision inbox.

Stop and verify this phase before moving on.

## Phase 3 — Itinerary intelligence

Deliverables:

- Drag-and-drop timeline.
- Mock routing adapter.
- Neighbor conflict detection.
- Conflict UI and third-friend messages.
- Mock place provider.
- Gap-fill recommendation flow.
- Recommendation accept/dismiss flow.
- Budget calculation and meter.

Stop and verify every MVP checklist item before moving on.

## Phase 4 — Polish and resilience

Deliverables:

- Map integration/fallback.
- Final itinerary tab.
- Empty/loading/error/offline states.
- Accessibility pass.
- Demo mode badge.
- README.
- Manual test pass.
- Seed reset script.

## Phase 5 — Stretch only after MVP is stable

Priority order:

1. Sunset-before-dinner suggestion.
2. Real Grok structured extraction.
3. Optional Grok commentary.
4. Place-provider real integration.
5. Routing-provider real integration.
6. Preference fairness meter.
7. Presence/live editing indicator.

### Hard stop rules

- Do not start Phase 5 within two hours of the demo.
- Freeze features at least 30 minutes before presenting.
- Use that time only for rehearsal, seed reset, visual polish, and critical bug fixes.

---

# 27. Stretch Features

Implement only after every MVP criterion passes.

## 27.1 Sunset suggestion

When dinner is scheduled near sunset:

- Retrieve sunset time.
- Find a nearby scenic point.
- Recommend a 15–30 minute stop if it fits.
- Explain timing and walking distance.

## 27.2 Preference fairness meter

Show whether the itinerary serves each person’s confirmed interests:

```text
Group balance: 4/4 travelers have at least one high-priority item represented.
```

Do not expose a competitive score between friends; use this only as a gentle completeness check.

## 27.3 Alternative-plan comparison

Show at most three plan modes:

- Best overall.
- Lowest cost.
- Lowest travel time.

Each plan must explain what it gives up.

## 27.4 Presence indicators

Show who is currently viewing the trip room. This is visual polish, not a prerequisite for multiplayer functionality.

## 27.5 Weather-aware advice

Only build if a reliable weather provider is available and all core work is stable.

---

# 28. Pitch-Ready Demo Script

Build the app so this demo can be executed in approximately 90 seconds.

## Hook — 10 seconds

> “Group trips do not fail because people cannot find places. They fail because preferences are buried in chat, decisions never close, and nobody knows whether the plan is actually realistic.”

## Live collaboration — 15 seconds

- Open two browser windows on the same trip.
- Add a chat message about food, shopping, budget, ferry, and no early mornings.
- Show the other window receive it in real time.

## Preference intelligence — 12 seconds

- Show “What Tether heard.”
- Confirm the group brief.

## Decision support — 15 seconds

- Show transport poll.
- Highlight the recommended ferry + subway option.
- Vote from both users.
- Show shared resolution and itinerary update.

## Reality check — 15 seconds

- Drag a stop to create an impossible travel segment.
- Show the conflict flag and third-friend message.

## Gap fill — 15 seconds

- Show a large gap.
- Show one recommended place with rating/reviews, cost, route impact, and explanation.
- Accept it.

## Close — 8 seconds

> “Tether treats group travel as a constrained decision problem: it extracts what people want, optimizes around time and cost, and turns group-chat chaos into one plan everyone can actually follow.”

---

# 29. README Requirements

The README must include:

1. Project description and screenshots/GIF placeholders if available.
2. Core feature list.
3. Architecture diagram in Markdown/ASCII.
4. Tech stack.
5. Prerequisites.
6. Client installation instructions.
7. Firebase setup instructions.
8. Cloud Functions setup instructions.
9. Environment variables table.
10. How to enable `DEMO_MODE`.
11. How to seed/reset the NYC Weekend trip.
12. How to run locally.
13. How to test in two browser windows.
14. How to deploy Firebase Hosting and Functions.
15. Privacy notes.
16. External-data disclaimer: routing, prices, ratings, availability, and provider data are estimates or provider-supplied and can change.
17. Hackathon track alignment.

---

# 30. Environment Variables

Create `.env.example` with at least:

```bash
# Client
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_MAPBOX_TOKEN=
VITE_DEMO_MODE=true

# Functions / server-only
GROK_API_KEY=
USE_MOCK_AI=true
USE_GROK_COMMENTARY=false
DEMO_MODE=true
USE_MOCK_PROVIDERS=true
GOOGLE_MAPS_API_KEY=
MAPBOX_SERVER_TOKEN=
PLACES_PROVIDER=mock
ROUTING_PROVIDER=mock
```

Never use variables beginning with `VITE_` for sensitive provider secrets.

---

# 31. Implementation Quality Bar

Before marking any task complete, verify:

- The app compiles without TypeScript errors.
- The relevant UI works in the browser.
- Firestore writes use expected paths and shapes.
- Server-only secrets are not exposed to client bundles.
- Demo mode still works.
- The feature does not create duplicate agent messages, conflicts, or recommendations.
- The feature is visually consistent with the dark blue/white design system.
- The feature has a loading and failure state where applicable.
- The feature does not create needless choice overload.

---

# 32. Immediate First Actions

Start now by doing the following in order:

1. Create the full repository structure described above.
2. Scaffold Vite + React + TypeScript + Tailwind.
3. Configure Firebase client and Functions project structure.
4. Add all shared TypeScript types.
5. Add design tokens and an initial dark trip-room layout.
6. Implement deterministic local demo fixtures for NYC Weekend.
7. Implement Firestore-compatible data services with a demo fallback.
8. Build the trip room shell, chat, side panels, and basic timeline.
9. Build the seed script and document how to run it.
10. Verify two-browser live synchronization.
11. Only then build preference extraction, polls, conflict detection, and gap fill.

At each phase, write a concise implementation summary in the README or a project-progress markdown file. Do not skip directly to real API integrations before the seeded demo flow works.

---

# 33. Final Success Standard

The finished Tether MVP should make a judge immediately understand all of the following:

- This is a real-time multiplayer product.
- This is materially different from a travel search engine.
- The AI understands normal group-chat planning language.
- The system reduces decision burden instead of creating more choices.
- The itinerary is constrained by real-world time, transport, cost, and quality considerations.
- Recommendations are transparent and user-controlled.
- The demo works reliably even if Wi-Fi or external APIs fail.
- The product directly addresses Optimization, Traveling, and Multiplayer tracks.

Build for a crisp, coherent, end-to-end experience—not feature count.
