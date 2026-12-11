<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Architecture

This document describes the monorepo structure, the Wear OS module graph, build conventions, mandatory file paths enforced by automated quality rules, and key architectural design choices. It covers the target design; [Implementation status](#implementation-status) lists what the Wear OS app contains today.

## 1. Repository layout

```text
numa/
  packages/core/         Shared TypeScript domain logic (reference implementation)
  server/                HTTP API, agents, prompts, providers, and Node.js + SQLite self-host runtime
  wearos/                Standalone Gradle multi-module Wear OS app (Kotlin, Wear Compose Material 3)
  web/                   Planned web companion app
  contracts/
    api/                 OpenAPI 3.1 specification for the watch-server HTTP API
    conformance/         Deterministic JSON vectors exported from packages/core
  legal/                 Legal bundle schema and development placeholder (no operator personal data)
  tools/                 Conformance runner, legal bundle generator, Wear OS and docs checks
  tests/                 Cross-cutting contract, conformance, legal, and Wear OS quality rule tests
  docs/                  Developer documentation
```

`packages/core/` is the reference implementation of domain rules shared across server and future web clients. `contracts/conformance/` captures deterministic JSON vectors across four time zones (`UTC`, `America/Mexico_City`, `America/New_York`, and `Asia/Kolkata`) that the Wear OS Kotlin models verify offline.

## 2. Wear OS modules

The single source of truth for module boundaries and allowed dependencies is [`wearos/architecture/modules.json`](../wearos/architecture/modules.json). Rule `ARCH-01` verifies that `wearos/settings.gradle.kts` and every module's `build.gradle.kts` stay in sync with that file.

| Module | Convention plugin | Responsibility | Allowed dependencies |
| --- | --- | --- | --- |
| `:app` | `numa.android.application` | `MainActivity`, `AppGraph`, `NumaApp` (single `AppScaffold` and `NavDisplay`), `IntentRouter`, `dev` and `prod` flavors | all modules |
| `:core:model` | `numa.kotlin.library` | Pure Kotlin domain models, validators, and JavaScript-compatible JSON/date/number/regex utilities matching `packages/core/src/` | none |
| `:core:domain` | `numa.kotlin.library` | Use cases, pacing/window policies, `LegalGate`, and repository/platform interfaces with injected clock and time zone | `:core:model` |
| `:core:designsystem` | `numa.android.library.compose` | Wear Compose Material 3 theme, color/typography/dimension/motion tokens, reusable components, and reduced-motion helpers | none |
| `:core:navigation` | `numa.android.library.compose` | Typed `NavKey` routes (`Routes.kt`) and `NumaNavHost` swipe-to-dismiss navigation wrapper | `:core:model` |
| `:core:data` | `numa.android.library` | Encrypted Room databases, DataStore preferences, persona/widget local storage, `LocalDataEraser`, and repository implementations | `:core:model`, `:core:domain` |
| `:core:network` | `numa.android.library` | `NumaApi`, `NumaHeaders`, `NumaHttpClient`, HMAC session authentication, WAV upload, and error mapping | `:core:model`, `:core:domain` |
| `:core:platform` | `numa.android.library.compose` | Permissions, sensors, location, pulse, audio capture, `NumaHaptics`, alarms, notifications, map intents, and `DevLog` | `:core:model`, `:core:domain`, `:core:designsystem` |
| `:core:testing` | `numa.android.library` | `ConformanceRunner`, conformance verification adapters against `contracts/conformance/`, and offline fixtures | `:core:model`, `:core:domain` |
| `:feature:legal` | `numa.android.feature` | Legal acceptance, privacy notice, terms reader, and consent withdrawal | `:core:model`, `:core:domain`, `:core:designsystem`, `:core:navigation`, `:core:platform` |
| `:feature:onboarding` | `numa.android.feature` | Boot placeholder, welcome, interactive presentation, onboarding interview, persona setup, and summary | same as above |
| `:feature:home` | `numa.android.feature` | Home/Settings pager, settings panes, and confirmation dialogs | same as above |
| `:feature:reminders` | `numa.android.feature` | Reminder hub, dictation/text entry, date/time picker, confirmation, and routine suggestions | same as above |
| `:feature:recommendations` | `numa.android.feature` | Context intro and permissions, preparation, suggestion carousel, details, plans, and AI reporting | same as above |
| `:feature:dayplan` | `numa.android.feature` | Interactive day-plan preparation, review, and local alternatives | same as above |
| `:feature:memory` | `numa.android.feature` | User memory inspection, editing, correction, and deletion | same as above |
| `:surface:tile` | `numa.android.library` | ProtoLayout Wear OS Tile service and future watch-surface widgets | `:core:model`, `:core:domain`, `:core:designsystem` |

**Dependency rules:**
- Feature modules never depend on another feature, `:core:data`, or `:core:network` (`ARCH-01`, `ARCH-07`).
- Cross-feature and data/network coordination flows through `:core:domain` interfaces wired in `AppGraph`.
- `:core:model` and `:core:domain` are pure Kotlin (`ARCH-02`): no `android.*` or `androidx.*` imports, and `:core:domain` receives its clock and `ZoneId` explicitly rather than reading system time.

### Implementation status

The table above describes each module's intended responsibility. Today the Wear OS app contains:

| Status | Modules |
| --- | --- |
| Implemented | `:app` (entry point, navigation host, flavors), `:core:model` (domain models verified against the conformance vectors), `:core:designsystem`, `:core:navigation`, `:core:testing`, and `:feature:onboarding` (boot, welcome and presentation) |
| Partial | `:core:platform` (reminder rescheduling receiver and `DevLog`) |
| Build file and README only | `:core:domain`, `:core:data`, `:core:network`, `:feature:legal`, `:feature:home`, `:feature:reminders`, `:feature:recommendations`, `:feature:dayplan`, `:feature:memory`, and `:surface:tile` |

Quality rules whose files do not exist yet report `pending` until their modules land; [`tests/wearos/ratchet.json`](../tests/wearos/ratchet.json) lists the rules that already pass.

## 3. Build configuration and flavors

- **Convention plugins** in `wearos/build-logic/convention/` (`numa.android.application`, `numa.android.library`, `numa.android.library.compose`, `numa.android.feature`, `numa.android.screenshot`, `numa.kotlin.library`) centralize SDK levels (`minSdk = 33`, `targetSdk = 36`, `compileSdk = 37`), JVM target, Compose compiler, Android Lint, and test configuration (`ARCH-04`, `ARCH-08`).
- **Pinned versions** live solely in `wearos/gradle/libs.versions.toml` (`ARCH-03`), verified by SHA-256 checksums in `wearos/gradle/verification-metadata.xml` (`SEC-04`).
- **Variants:**

| Variant | Purpose |
| --- | --- |
| `prodRelease` | Release build with R8 minification and resource shrinking (`SEC-01`), `applicationId = "net.maniacos.numa"` (`ARCH-05`), and no development tools (`ARCH-06`). Requires `-Pnuma.apiUrl=https://...` (`NET-01`). |
| `devDebug` | Development build with `applicationIdSuffix = ".dev"`, `DevLog` active in `src/dev`, default `NUMA_API_URL = "http://10.0.2.2:8788"` (overridable with `-Pnuma.devApiUrl=...`), and cleartext traffic allowed only for `10.0.2.2` in `src/dev/res/xml/network_security_config.xml`. |

## 4. Path conventions enforced by quality rules

Base package: `net.maniacos.numa` under `src/main/kotlin` (abbreviated as `...`). Several of these files belong to modules that are not implemented yet; the paths are fixed in advance so the rules apply as soon as the files appear. Changing any path below requires updating the corresponding rule in `tests/wearos/rules/` and its fixture in the same commit.

| File or directory | Module | Enforcing rules |
| --- | --- | --- |
| `.../app/NumaApp.kt` (single `AppScaffold`) | `:app` | `UI-01` |
| `.../app/IntentRouter.kt` (sole launch intent parser) | `:app` | `NAV-04` |
| `.../core/navigation/Routes.kt` and `NumaNavHost.kt` | `:core:navigation` | `NAV-01` |
| `.../core/designsystem/theme/NumaColors.kt`, `NumaTypography.kt`, `NumaMotion.kt`, `NumaDimens.kt` | `:core:designsystem` | `UI-07`, `UI-08`, `UI-13`, `UI-14`, `UI-15`, `A11Y-03` |
| `.../core/designsystem/component/AiReportAction.kt` | `:core:designsystem` | `AI-02`, `AI-03` |
| `.../core/model/json/JsJson.kt` | `:core:model` | `NET-05` |
| `.../core/domain/legal/LegalGate.kt` | `:core:domain` | `PRIV-01` |
| `.../core/data/LocalDataEraser.kt` and encrypted storage key wrapper | `:core:data` | `PRIV-05`, `SEC-10` |
| `.../core/network/NumaApi.kt`, `NumaHeaders.kt`, `NumaHttpClient.kt` | `:core:network` | `NET-02`, `NET-03`, `NET-04`, `NET-07` |
| `.../core/platform/permission/` | `:core:platform` | `PERM-04`, `PERM-05` |
| `.../core/platform/haptics/NumaHaptics.kt` (`DEFAULT_ENABLED = false`) | `:core:platform` | `A11Y-04` |
| `.../core/platform/alarm/ReminderScheduler.kt`, `SuggestionScheduler.kt`, `RescheduleReceiver.kt` | `:core:platform` | `ALARM-01`..`04` |
| `.../core/platform/notification/NotificationChannels.kt`, `SuggestionNotification.kt` | `:core:platform` | `NOTIF-01`..`04` |
| `.../core/platform/log/DevLog.kt` (no-op in `main`; implementation in `src/dev`) | `:core:platform` | `PRIV-03`, `ARCH-06` |
| `src/main/res/values/strings.xml` | UI modules | `UI-09` |

## 5. Dependency injection, state, and key design choices

These choices apply to the modules as they are implemented; the storage and network bullets describe modules that do not exist yet.

- **Manual dependency graph:** `AppGraph` in `:app` creates singletons (repositories, API client, schedulers) once per process inside `NumaApplication` and provides factories for feature ViewModels. Avoiding DI code generation keeps build times fast and keeps `:core:domain` tests container-free.
- **State management:** Each feature exposes an immutable `StateFlow<UiState>`. Broadcast receivers and `TileService` access shared hooks through interfaces owned by `:core:domain` or `:core:platform`.
- **Encrypted local storage:** Context observations, stays, and reminders use Room backed by SQLCipher with random key material wrapped by an `AndroidKeyStore` AES-GCM key, while lightweight preferences use DataStore in app-private `filesDir`.
- **Exact JSON compatibility:** Network responses decode with `kotlinx.serialization`, while payloads whose hashes or canonical representations must match `packages/core` byte for byte serialize through `JsJson` over OkHttp.
- **System font and OLED dark theme:** Numa uses the watch's system sans-serif typeface over a `#000000` background with a SplashScreen matching the launcher icon over black.
- **Test stack:** JUnit Jupiter in `:core:model`, `:core:domain`, and `:core:testing`; Robolectric + JUnit 4 + Roborazzi in Wear Compose UI modules for deterministic round-screen layout and screenshot checks.

## 6. Server architecture overview

`server/` provides a stateless-core HTTP API over Node.js and SQLite for self-hosting:
- Shared domain validation and context rules imported directly from `packages/core/`.
- Session authentication, per-installation and global quota enforcement, and rate limiting.
- Pluggable LLM and speech-to-text providers (OpenAI-compatible and AWS Bedrock) configured solely through environment variables.
- Legal bundle verification generated from `legal/` via `tools/legal/generate.mjs`, ensuring every server instance presents its own operator texts.
