<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Numa Functional Specification

This document specifies Numa's user-facing behavior across the smartwatch experience and shared domain logic in [`packages/core`](../../packages/core/README.md). Capabilities described here reflect the product design; most Wear OS features are not implemented yet. See [Implementation status](../architecture.md#implementation-status) for what the app contains today.

## 1. Core Experience

Numa is a personal AI agent designed for smartwatches that learns progressively from authorized sources and offers timely, concrete suggestions without competing for attention.

The product cycle follows seven stages:

1. **Collect authorized signals** — onboarding answers, reminders, conversations, explicit feedback, and (when granted) device sensors, location, and external context.
2. **Interpret context and patterns** — derive structured temporal, activity, and spatial indicators locally.
3. **Maintain profile and memory** — update user-controlled Markdown memory files while distinguishing explicit declarations from observations and hypotheses.
4. **Evaluate opportunities** — decide whether something useful, realistic, and well-timed is available.
5. **Recommend or plan** — present concrete suggestions, routine reminders, or a realistic day plan through the watch UI, tile, or quiet notification.
6. **Observe outcomes** — record accept, dismiss, postpone, or correction signals.
7. **Learn and adapt** — strengthen or retire hypotheses over time when learning is enabled.

### Knowledge Types

Numa keeps four categories of knowledge distinct:

- **Declaration:** something the user explicitly stated (for example, an interest or preference during onboarding or conversation).
- **Observation:** a recorded event with source and timestamp (for example, completed reminders or authorized sensor readings).
- **Hypothesis / inferred pattern:** an interpretation supported by repeated observations, carrying provenance, recency, and uncertainty; contradicted or stale hypotheses weaken and are retired.
- **Inferred preference:** a likely preference learned from interactions, always kept separate from explicit user declarations.

Absence of a permission or sensor capability is always treated as unknown information rather than inferred as a preference or fact.

## 2. First-Run, Consent Gate, and Onboarding

### Boot and Welcome

- On launch, the boot screen shows the Numa icon on pure black (`#000000`) and displays a gentle wait label if initialization exceeds `500 ms`.
- Before any network request, sensor read, audio capture, or location access occurs, the user must review and accept the privacy notice and terms published by their configured server (`PRIV-01`).
- Optional treatments (remote AI assistance and ongoing memory learning) are independent toggles that persist locally and queue durable consent receipts when online. Withdrawing acceptance disables optional treatments, cancels automatic notification schedules, and halts network calls.

### Presentation

- After welcome, a brief multi-scene presentation introduces Numa with automatic pacing (`3090 ms` per scene), tap-left/tap-right navigation, press-and-hold to pause, and an initial gesture hint (`4200 ms`).
- The presentation concludes with a summary card leading into the onboarding interview.

### Onboarding Interview

- Seven sequential steps capture preferred name, interests, current priorities, everyday friction points, rhythm/availability windows, and preferred communication style (style stays last).
- Users may answer by voice (always transcribed and displayed for review before advancing) or keyboard.
- Selecting "only when I open Numa" for availability is exclusive with proactive time windows and never implies notification permission.
- The review summary lets the user jump directly to edit any individual answer and return straight to the summary.
- On approval, Numa builds provisional local profile documents immediately and initializes the user persona when remote AI is enabled.

## 3. Feature Flows

### Home

- Central hub providing quick access to Reminders, Recommendations, Day Plan, Memory, and Settings.
- Swiping back on Home exits the app cleanly to the watch launcher.

### Reminders

- Lists upcoming commitments with clear titles, times, and quick completion or deletion (deletion always requires a confirmation step).
- **Creation flow:** prompt (voice or keyboard) -> transcription/text review -> date selection -> time selection -> confirmation -> scheduled confirmation.
- **Routine suggestions:** identifies recurring everyday tasks the user frequently schedules and proposes turning them into upcoming reminders without creating anything unconfirmed.
- Reminders use exact alarms when granted (`SCHEDULE_EXACT_ALARM`) and fall back gracefully to `setWindow(...)` when unavailable (`ALARM-01`), rescheduling after reboot, time change, or timezone change (`ALARM-03`).

### Recommendations

- Presents concrete, actionable suggestions tailored to the user's profile, time of day, weather, and nearby places when authorized.
- While generating, displays honest preparation states reflecting real progress (context gathering, tool lookup, reasoning) rather than fake timers.
- Every suggestion carries a clear AI disclosure label paired with a report action (`AI-02`, `AI-03`).
- Detail view supports **Interested**, **Not interested**, **Postpone**, and **Correct** feedback actions.
- A Wear OS tile surfaces the current top suggestion at a glance with a short AI label and opens the app on tap.

### Day Plan

- Generates a structured itinerary for today (or tomorrow when invoked late in the evening) combining protected user reminders with realistic proposed activities.
- **Minimum activity floor:** target activity count adapts to remaining hours until `21:00` local time (at least 3 activities with 8+ hours remaining, 2 with 4+ hours, 1 otherwise; tomorrow counts from `09:00`), capped by the configured maximum.
- **Realism and verification:**
  - Proposed external visits verify published opening hours for the target date and travel-time feasibility against neighboring items.
  - Unverified venues are rejected or replaced by verified alternatives or personal activities without removing or altering protected user commitments.
  - Reopening or repeating generation on an already-accepted plan respects a cooldown and avoids discarding drafted reviews.
  - Users can request a local single-activity alternative that replaces only that slot while keeping surrounding protected items intact.
  - If remote inference exhausts its budget or is offline, a deterministic local fallback produces a valid draft.

### Memory and Profile

- Memory belongs to the user: every stored declaration, preference, and learned entry can be viewed, corrected, deleted, or exported.
- Editing or deleting an entry purges derived projections cleanly while preserving unrelated memories.
- Users can toggle ongoing learning off at any time without losing explicitly approved profile declarations.

### Settings and Data Erasure

- Provides controls for communication style, notification time windows, haptics (disabled by default), optional AI and learning toggles, legal notice review, consent withdrawal, and full local data erasure.
- Erasing local data clears every local database (`PRIV-05`) and resets the watch to the pre-consent state.

## 4. Proactive Notifications and Time Windows

- Automatic suggestion notifications only fire inside the user's chosen availability windows and never when "only when I open Numa" is selected.
- Delivery respects daily caps, inter-notification cooldowns, deduplication, and expiration so stale suggestions are never resurfaced.
- Each suggestion notification presents three actions (`NOTIF-03`):
  - **Accept** — records positive feedback in the background without opening the app.
  - **Dismiss** — records dismissal in the background without opening the app.
  - **Inspect (`?`)** and tapping the notification body — opens the app directly to the suggestion detail screen.
- All notifications check runtime `POST_NOTIFICATIONS` permission before posting (`NOTIF-02`) and use only the approved channel IDs (`NOTIF-01`).

## 5. System Back Navigation Contract

Every screen in Numa responds to the Wear OS system swipe-to-dismiss gesture (`NAV-01`, `NAV-03`):

| Screen / State | System Back Action |
| --- | --- |
| Home | Exits Numa to the watch launcher |
| Reminders / Recommendations / Day Plan / Memory / Settings | Returns to Home |
| New reminder input (with keyboard open) | Closes keyboard and stays on input selection |
| New reminder input (voice/keyboard choice) | Returns to Reminders |
| Reminder text review | Cancels creation draft and returns to Reminders |
| Reminder date -> time -> confirmation | Steps back one stage in the wizard |
| Reminder scheduled confirmation | Returns to Reminders |
| Delete confirmation dialog | Dismisses dialog without deleting |
| Routine suggestions | Returns to Reminders |
| Recommendations loading or feed | Returns to Home |
| Recommendation detail | Returns to Recommendations feed |
| Day Plan loading, review, or detail | Returns one level up without losing saved plans |

No screen traps the user in an empty `BackHandler`, blocks dismissal while loading, or requires a double-back gesture to exit.
