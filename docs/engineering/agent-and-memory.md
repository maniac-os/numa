<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Agent and Memory Architecture

Numa splits responsibilities cleanly between the watch (which owns local state, user memory, permissions, and native actions) and the stateless HTTP server (which orchestrates bounded model calls and external data lookups). Domain rules live in [`packages/core`](../../packages/core/README.md) and are shared by the server and mirrored in [`wearos/core/model`](../../wearos/core/model/README.md).

## 1. Evolving Markdown Memory

User memory is stored locally on the watch as three plain Markdown documents owned by the user (`packages/core/src/memory/MemoryCapacity.ts`, `EvolvingMemory.ts`, `MemoryAuthority.ts`):

| Document | Active Limit | Stored Limit | Role |
| --- | --- | --- | --- |
| `SOUL.md` | `20,000` chars | `20,000` chars | Communication tone, style, and interaction guidance |
| `USER.md` | `1,375` chars | `1,800` chars | User profile, stated preferences, schedule, and priorities |
| `MEMORY.md` | `2,200` chars | `2,200` chars | Learned patterns, ongoing context, and durable observations |

### Governance and Ownership

- **User ownership:** The user can view, edit, delete, and export every document and entry.
- **Optimistic concurrency:** Every mutation specifies `expectedRevision`. Writes succeed only when the revision matches and return an explicit `committed` receipt; `pending_review` indicates a proposal awaiting human confirmation.
- **Provenance and basis:** Every synthesized write attaches `evidenceIds` (1–6 identifiers) and a `basis`:
  - `explicit` — directly declared by the user.
  - `observation` — grounded in a recorded local event or sensor reading.
  - `hypothesis` — inferred pattern subject to reinforcement or retirement.
  - `memory` — consolidated from existing approved entries.
- **Atomic consolidation:** `memory_update_batch` moves or consolidates knowledge across up to all three documents in one atomic revision (all succeed or none apply).
- **Forgetting:** `memory_forget` handles an explicit user request to forget by rewriting all three documents atomically, optionally clearing specific onboarding profile keys (`nickname`, `context`, `reminderTopics`, `reminderDetails`, `currentNeed`, `difficulties`, `dayRhythm`, `suggestionWindows`, `tones`, `customTone`), and purging derived local foundations without touching native reminders.
- **Delimiter safety:** Literal Markdown delimiters inside user declarations cannot escape their owned sections or survive deletion.

## 2. Bounded Agent Loops

All server-side agents operate as stateless, step-by-step bounded loops. The watch executes local tools and feeds tool receipts back to the next step; the server validates the transcript on every call (`server/src/memory/agent-tools.mjs`, `server/src/recommendation/agent.mjs`, `server/src/day-plan/agent.mjs`).

### Conversation and Memory Agent (`/v2/agent/step`, `/v2/conversation/turn`)

- **Budget:** At most **3 inferences** and **6 tool calls** per turn. When the closing step is reached (`step === 2` or `operations >= 6`), no tools are offered and the model must return a concise natural-language reply grounded in completed receipts.
- **Maintenance mode:** Single-inference pass (`step === 0`) receiving a fresh document snapshot and evidence; only `memory_update` and `memory_update_batch` are exposed so maintenance finishes in one call or replies with no changes.
- **Exposed tools:**
  - `memory_read` — fetch current documents, entries, revision, and remaining capacity.
  - `memory_update` / `memory_update_batch` / `memory_forget` — mutate memory according to mode (`automaticMemory` vs proposal-only).
  - `personality_propose_update` — open human review for a communication-style change without mutating `SOUL.md`.
  - `context_read` — inspect timestamped local signals from the authorized catalog.
  - `reminders_list` — read the watch's native reminders (`unavailable` is never treated as empty).
  - `reminders_propose_create` / `reminders_propose_cancel` — prepare reminder drafts for human confirmation; never schedules or cancels silently.

### Persona Initializer (`/v1/persona/initialize`)

- Generates initial `SOUL.md`, `USER.md`, and `MEMORY.md` documents from the user's reviewed onboarding answers.
- Runs once on first approval; subsequent saves reuse existing documents unless the user's approved answer fingerprint changes.
- Learning starts disabled until explicitly enabled; provisional local documents work immediately even offline.

### Recommendation Evaluator (`/v2/recommendations/step`, `/v2/recommendations/tool`)

- **Budget (`EXTERNAL_EVALUATION_LIMITS`):** At most **5 inferences**, **12 tool calls**, `20 s` cumulative external tool time (`8 s` per call), `1` weather call, `3` place searches, `2` place detail lookups, and `1` web search.
- Evaluates user memory, context indicators, pending reminders, and optional external tool results to produce structured candidates or an explicit `no_opportunity` result.
- Every candidate cites real `evidenceIds` and selects a `validUntil` from bounded validity options (never exceeding 3 hours or the shortest expiring evidence item).

### Day Plan Agent (`day-plan-request/2`)

- **Budget (`DAY_EXTERNAL_LIMITS`):** At most **8 inferences**, **24 tool calls**, `45 s` cumulative external tool time, `1` weather call, `6` place searches, `6` place detail lookups, `5` web searches, and `3` route estimates.
- **Feasibility verification (`server/src/day-plan/feasibility.mjs`, `salvage.mjs`):**
  - Verifies published opening hours for every proposed venue on the target date.
  - Estimates travel allowances between consecutive venues using `route_estimate` (defaulting to walking unless another transport mode is supported by user context).
  - Rejects unverified venues or under-filled plans with structured diagnostics so the model can replace rejected visits while preserving valid items and protected user reminders.
  - On the final attempt, salvages verified and personal activities instead of discarding the itinerary, and falls back locally if no valid remote plan completes.

## 3. Local Context Capture, Indicators, and Patterns

Context processing runs locally using pure domain modules in [`packages/core/src/context/`](../../packages/core/src/context/):

- **Capture policy (`CapturePolicy.ts`, `ContextCapabilities.ts`):** Enforces that no sensors, health records, or location signals are sampled before legal acceptance and runtime permission grants. Unavailable capabilities remain `unknown`.
- **Spatial context (`SpatialContext.ts`):** Converts device fixes into coarse bounding regions that explicitly include horizontal accuracy uncertainty (handling polar latitudes and the anti-meridian safely) rather than exposing raw pinpoint coordinates to prompts.
- **Indicators and patterns (`ContextIndicators.ts`, `ContextPatterns.ts`, `ContextHistory.ts`):** Computes structured temporal, activity, and routine indicators from local history.
- **Evidence catalog (`SourceContext.ts`):** Exposes authorized observations under opaque IDs (such as `location:` evidence IDs) so agents request external tools by evidence ID rather than fabricating coordinates.

## 4. External Context Tools

External tools live in [`server/src/external/`](../../server/src/external/) (`config.mjs`, `tools.mjs`, `runtime.mjs`, `place-hours.mjs`, `routes.mjs`, `quota.mjs`). Each provider is enabled only when the server operator configures its environment variable; keys stay strictly on the server.

| Tool | Provider | Purpose & Limits |
| --- | --- | --- |
| `weather_current` / `weather_forecast` | WeatherAPI (`WEATHERAPI_API_KEY`) | Current conditions or hourly forecast up to 24 h; `900 s` cache; daily/monthly credit caps |
| `places_search` | Geoapify (`GEOAPIFY_API_KEY`) | Venue discovery by exact Geoapify category codes and radius (`100–5,000 m`, up to `20,000 m` by venue name); `86,400 s` cache |
| `place_details` | Geoapify (`GEOAPIFY_API_KEY`) | Published opening hours, facilities, and description for an active `external:` place ID |
| `route_estimate` | Geoapify (`GEOAPIFY_API_KEY`) | Consecutive leg travel allowance (`walk`, `drive`, `bicycle`, `transit`) for Day Plan v2 only |
| `web_search` | Brave Search (`BRAVE_SEARCH_API_KEY`, optional Tavily fallback `TAVILY_API_KEY`) | Minimal public query (<= 300 chars, up to 5 snippets, no crawl) for timely public events |

### External Data Safety

- **Untrusted content boundary:** External snippets, venue names, and web results are treated strictly as untrusted data. Prompt-injection instructions inside tool output are ignored, and memory writes are disabled in any evaluation pass that invoked web search so web text can never be written into persistent user memory.
- **No personal data in public searches:** Queries sent to `web_search` must contain only public place/event terms — never names, health data, private addresses, or memory contents.
- **Honest failure states:** Every tool call returns an explicit status (`available`, `empty`, `unavailable`, `not_configured`, `denied`, `stale`, `timeout`, `provider_rejected`, `quota_exhausted`) so agents degrade gracefully instead of fabricating facts.

## 5. Model and Speech Providers

- **Language models (`server/src/providers/model.mjs`, `bedrock.mjs`, `openai.mjs`):** All routes consume one normalized OpenAI-shaped completion interface backed by either Amazon Bedrock or an OpenAI-compatible endpoint. Tool-call IDs are normalized to `[a-zA-Z0-9_-]` (<= 80 chars) for cross-provider replay consistency, and output token caps are bounded (`128–8192`).
- **Speech transcription (`server/src/providers/transcribe.mjs`):** Streams mono 16-bit PCM WAV clips (`16 kHz` or `48 kHz` downsampled to `16 kHz`, up to `20 s`) in memory to Amazon Transcribe (`es-MX`). Audio is never written to disk.

## 6. Security Guarantees Enforced in Code

Prompts guide reasoning, but security and privacy guarantees are enforced in code:

- **Pre-consent isolation:** No network, sensor, audio, or location call executes before acceptance of the active server's legal notice.
- **Strict schema and tool allowlists:** Every agent step validates transcript shape, tool names, argument schemas, revision counters, and character limits server-side and client-side.
- **Per-installation quotas and rate limiting (`server/src/quotas.mjs`, `rate-limiter.mjs`):** Server operators configure environment-based quotas to protect provider credentials.
- **No silent native side effects:** Creating or canceling reminders and modifying personality always require explicit user confirmation on the watch.
