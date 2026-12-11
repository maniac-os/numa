<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Wear OS Quality Standards

**Pre-merge verification:**
- `node tools/check-wearos.mjs` executes the automated rules in this specification against `wearos/`.
- Every rule is verified by unit tests and fixtures under `tests/wearos/`.
- Manual checks distinguish emulator verification from checks that require a physical watch.
- **Until a rule is implemented and passing, a requirement is not treated as satisfied.**

This document defines the engineering, UI, privacy, security, and platform standards for Numa's Wear OS app. See [Architecture](architecture.md) for module layout and path conventions, and [Permissions](permissions.md) for the runtime permission matrix.

**Levels:**
- **Required:** platform mandate or core product invariant. Violations fail checks and block merges.
- **Recommended:** best practice or optional safeguard. Violations emit warnings unless `--strict` is enabled.

**Check types:**
- `auto`: enforced by a rule with the same ID under `tests/wearos/rules/`.
- `auto (<ID>)`: enforced by the referenced automated rule.
- `vectors`: verified by the conformance vectors in `contracts/conformance/`.
- `manual: emulator` / `manual: physical watch` / `manual: release bundle`: verified outside static analysis.

**Changing a rule:** update this document, the rule code, its fixture and mutation test, and `tests/wearos/rules.lock.json` in the same commit without mixing application code. Removing a rule or lowering a `Required` rule needs maintainer review.

## 1. Wear OS app quality

Based on the [Wear OS app quality guidelines](https://developer.android.com/docs/quality-guidelines/wear-app-quality).

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| WEAR-01 | Required | Respect system font scaling without overlap or clipping | Theme typography in `sp`; `@WearPreviewFontScales` previews and scaled round-screen layout tests | manual: emulator (+ UI-10, A11Y-02) |
| WEAR-02 | Required | Interactive touch targets of at least 48x48 dp | Wear Compose Material 3 controls and `NumaDimens.touchTarget = 48.dp` | manual: emulator (+ UI-15) |
| WEAR-03 | Required | Swipe-to-dismiss supported on screens | Wear Compose Navigation 3 with `SwipeDismissableSceneStrategy`; Wear pager yields gesture on its first page | manual: emulator (+ NAV-01, UI-12) |
| WEAR-04 | Required | Preserve state on exit and restore on return | Local state persisted and restored cleanly across cold starts | vectors + manual: emulator |
| WEAR-05 | Required | Correct launcher icon and app name | `@mipmap/numa_launcher` and `Numa` | auto (UI-16) + manual: emulator |
| WEAR-06 | Required | Scroll indicator visible during scrollable interaction | `ScreenScaffold` with `NumaScrollIndicator` and active scroll state | manual: emulator |
| WEAR-07 | Required | Tile handles unconfigured state and provides a picker preview | Displays a prompt to open Numa before legal acceptance; picker preview provided | manual: emulator |
| WEAR-08 | Required | Pure black OLED background in the app and tile | `NumaColors.background = Color(0xFF000000)` and black window theme | auto (UI-14) |
| WEAR-09 | Required | Minimum text size of 12 sp for essential text and 10 sp for non-essential text | Theme typography enforces `>= 10.sp` globally and `>= 12.sp` for essential text | auto (UI-15) + manual: emulator |
| WEAR-10 | Required | Splash screen displays launcher icon over black | AndroidX SplashScreen over black window background | auto (UI-14) + manual: emulator |
| WEAR-11 | Required | All content fits round watch screens from 192 dp diameter upward | Layout and screenshot tests at small (192 dp), large (227 dp), and reference (233 dp) round sizes | manual: emulator |
| WEAR-12 | Required | Installs, launches, and completes core flows without crashes | Unit tests, Robolectric tests, and emulator/device verification | manual: emulator + physical watch |
| WEAR-13 | Required | Does not prompt for username/password login on the watch | Anonymous installation sessions without watch sign-in forms | manual: emulator |
| WEAR-14 | Required | 64-bit native library support (`arm64-v8a`) | Native dependencies include `arm64-v8a` | manual: release bundle |

## 2. Wear Compose Material 3 UI

Based on the [Compose for Wear OS guide](https://developer.android.com/training/wearables/compose).

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| UI-01 | Required | Single `AppScaffold` in the entire app | Declared once in `NumaApp.kt` inside `:app`, wrapping `NumaNavHost` | auto |
| UI-03 | Required | No `ScalingLazyColumn`, Wear Compose Material 2 (`androidx.wear.compose.material.`), or Horologist | Uses `TransformingLazyColumn` and `androidx.wear.compose.material3` | auto |
| UI-04 | Required | Every `TransformingLazyColumn` passes explicit `contentPadding` | Provided from `ScreenScaffold` or `NumaDimens` | auto |
| UI-05 | Required | Items in `TransformingLazyColumn` apply `transformedHeight` and `SurfaceTransformation` | Scales curved list edges smoothly on round screens | auto |
| UI-06 | Required | `EdgeButton` is only placed inside `ScreenScaffold`'s `edgeButton` slot | Bottom curved primary action button | auto |
| UI-07 | Required | No hardcoded `Color(...)` values outside `:core:designsystem` | Uses `NumaColors` and `MaterialTheme.colorScheme` tokens | auto |
| UI-08 | Required | No hardcoded `.sp` font sizes outside `:core:designsystem` | Uses `NumaTypography` and `MaterialTheme.typography` styles | auto |
| UI-09 | Required | No hardcoded user-facing strings in UI code | Reads UI text from `stringResource` / `strings.xml` | auto |
| UI-10 | Required | Every `*Screen` file provides `@WearPreviewDevices` and `@WearPreviewFontScales` previews | Previews live in the same file as the screen | auto |
| UI-11 | Required | No keep-screen-on flags or wake locks (`keepScreenOn`, `FLAG_KEEP_SCREEN_ON`, `WakeLock`) | Numa lets the watch dim and return to the watch face normally | auto |
| UI-12 | Required | Paging uses `androidx.wear.compose.foundation.pager`, never `androidx.compose.foundation.pager` | Wear pager yields swipe-to-dismiss cleanly on its first page | auto |
| UI-13 | Required | Animation durations come from `NumaMotion`; screen transitions are at least 200 ms | `NumaMotion.screen = 220` ms; reduced to 0 ms when reduced motion is active | auto |
| UI-14 | Required | Pure black background and SplashScreen over black | `NumaColors.background = Color(0xFF000000)` and `Theme.SplashScreen` with black background | auto |
| UI-15 | Required | Typography tokens are at least 10 sp and touch target token is at least 48 dp | Verified on `NumaTypography` and `NumaDimens` | auto |
| UI-16 | Required | App launcher icon and app name are declared and exist | `android:icon="@mipmap/numa_launcher"` and `app_name` = `Numa` | auto |
| UI-17 | Recommended | Round-screen margins scale proportionally with screen width | Fractional screen insets in `NumaDimens` | manual: emulator |

## 3. Navigation, rotary input, accessibility and haptics

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| NAV-01 | Required | Wear Compose Navigation 3 with `rememberSwipeDismissableSceneStrategy`; no `androidx.navigation.compose` | `NumaNavHost` in `:core:navigation` | auto |
| NAV-03 | Required | No empty `BackHandler` and no back navigation blocked by loading state | System back cancels in-flight operations cleanly | auto |
| NAV-04 | Required | Entry-point intents and extras (notifications, tiles, reminders) are parsed only in `IntentRouter` | Single intent routing boundary in `:app` | auto |
| NAV-05 | Required | Every scrollable container responds to rotary input; no feature depends solely on rotary input | Wear Compose Material 3 `rotaryScrollable` defaults plus touch controls | manual: emulator + physical watch |
| A11Y-01 | Required | `Icon` and `Image` declare `contentDescription` (`null` only when purely decorative) | Descriptive labels come from string resources | auto |
| A11Y-02 | Required | Never override `fontScale` outside previews and tests | Honors system font scaling | auto |
| A11Y-03 | Required | Contrast ratios: `text` over `background`, `surface`, `selectedSurface`, and `iconSurface` >= 8:1; `muted` over `background` and `surface` >= 8:1; `danger` over `surface` >= 8:1; `background` over `accent` >= 5:1 | Verified mathematically on `NumaColors` | auto |
| A11Y-04 | Required | Vibration is accessed only through `NumaHaptics`, respecting user settings and disabled by default (`DEFAULT_ENABLED = false`) | Haptic feedback is opt-in | auto |

## 4. Permissions and privacy

Based on [Wear OS permissions](https://developer.android.com/training/wearables/apps/permissions) and [Health Services permissions](https://developer.android.com/health-and-fitness/health-services/permissions). See [Permissions](permissions.md) for the complete per-permission matrix.

**Core privacy invariants:**
- No network calls, sensor registrations, or location requests before the user accepts the legal notice for their server.
- Every runtime permission is requested in context, after an in-app explanation.
- Denying an optional permission degrades gracefully without blocking the rest of the app.
- Context capture runs only while the app is in the foreground.

Manifest rules run against `wearos/app/src/main/AndroidManifest.xml` during development and also against the merged release manifest (`node tools/check-wearos.mjs --merged <path>`) before release.

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| MAN-01 | Required | `<uses-feature android:name="android.hardware.type.watch" android:required="true"/>` | Watch-only application | auto |
| MAN-02 | Required | `com.google.android.wearable.standalone` is `true` | Works standalone without a companion phone app | auto |
| MAN-03 | Required | `android:allowBackup="false"` and `dataExtractionRules` excluding all domains | Local data stays on-device and is erased on uninstall | auto |
| MAN-04 | Required | `networkSecurityConfig` forbids cleartext traffic and user certificates; no `usesCleartextTraffic="true"` | Main manifest allows HTTPS with system CAs only; `dev` flavor adds a scoped exception for `10.0.2.2` | auto |
| MAN-05 | Required | Every component explicitly sets `android:exported`; only the launcher activity and tile/widget services protected by `BIND_*` permissions may be exported | Internal receivers set `exported="false"` | auto |
| MAN-06 | Required | Exactly one `MAIN`/`LAUNCHER` activity | `MainActivity` | auto |
| MAN-07 | Required | No `android:debuggable` or `android:testOnly` in the manifest | Controlled exclusively by build types | auto |
| MAN-08 | Required | `<queries>` declares a `VIEW` intent for the `geo:` scheme | Launches watch map apps when opening a place | auto |
| PERM-01 | Required | Declared permissions must belong to the approved list in `tests/wearos/policy/permissions.json` | Strict allowlist of normal, special, and runtime permissions | auto |
| PERM-02 | Required | Forbidden permissions are never declared (`ACCESS_BACKGROUND_LOCATION`, `USE_EXACT_ALARM`, `FOREGROUND_SERVICE*`, background health, `USE_FULL_SCREEN_INTENT`, `SYSTEM_ALERT_WINDOW`, `QUERY_ALL_PACKAGES`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, `WAKE_LOCK`, `HIGH_SAMPLING_RATE_SENSORS`, accounts, contacts, phone, external storage) | Strip any transitive library permission with `tools:node="remove"` | auto |
| PERM-03 | Required | `BODY_SENSORS` sets `android:maxSdkVersion="35"` and is paired with `android.permission.health.READ_HEART_RATE` | Supports both API 33–35 and API 36+ heart-rate permissions | auto |
| PERM-04 | Required | Runtime permission requests live only under `core/platform/.../permission/` | Centralized permission requester called in context by features | auto |
| PERM-05 | Required | Location requests ask for `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` together | Lets the user grant approximate-only location | auto |
| PERM-06 | Required | Every declared runtime permission is documented in section 1 of `docs/permissions.md` | Keeps permission documentation in sync with the manifest | auto |
| PERM-07 | Required | Permission timing, denial fallback, system settings recovery, and revocation purge behave as documented | Tested with `pm revoke`, `pm grant`, and `appops` on emulator | manual: emulator |
| PRIV-01 | Required | Sensors, location, audio capture, and network calls are gated by `LegalGate` | Enforced in code before any processing starts | auto |
| PRIV-02 | Required | No third-party analytics, advertising, or crash-reporting SDKs | Zero tracking dependencies | auto |
| PRIV-03 | Required | No `android.util.Log`, `println`, or `printStackTrace` in `src/main` | `DevLog` is a no-op in `main`/`prod` and only logs in `dev` builds | auto |
| PRIV-04 | Required | No hardware or persistent device identifiers (`ANDROID_ID`, advertising ID, serial, telephony IDs) | Installations use a random app-scoped UUID | auto |
| PRIV-05 | Required | `LocalDataEraser` clears every `@Database` and local preference store | Ensures consent withdrawal and memory deletion erase all local data | auto |

### 4.1 Sensors, location and battery

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| SENS-01 | Required | Sensors and location register in `onStart` and release in `onStop` | Foreground-only context capture | manual: emulator |
| SENS-02 | Required | Bounded duty cycles: steps, off-body wear, ~5 Hz linear acceleration in 60 s windows, 20 s pulse every 300 s, location at most every 60 s | Constants enforced in domain and platform code | vectors |
| SENS-03 | Required | Stays, patterns, and indicators match the shared core reference models | Verified against `SpatialContext`, `ContextPatterns`, `ContextIndicators`, and `CapturePolicy` vectors | vectors |
| SENS-04 | Required | Precise coordinates never leave the watch; only coarse areas are sent externally | Coarse area rounding enforced in `CapturePolicy` | vectors |

### 4.2 Alarms, reminders and notifications

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| ALARM-01 | Required | Exact alarms are scheduled only in `ReminderScheduler`, checking `canScheduleExactAlarms()` with a `setWindow` fallback | Graceful degradation when exact alarm access is denied | auto |
| ALARM-02 | Required | `AlarmManager` is used only in `ReminderScheduler` and `SuggestionScheduler` | Suggestions always use inexact alarms | auto |
| ALARM-03 | Required | A broadcast receiver reschedules alarms on `BOOT_COMPLETED`, `TIME_SET`, `TIMEZONE_CHANGED`, `MY_PACKAGE_REPLACED`, and `SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED` | `RescheduleReceiver` | auto |
| ALARM-04 | Required | Alarm `PendingIntent` request codes are stable and derived from record IDs, never from timestamps or randomness | Allows reliable cancellation and updates | auto |
| ALARM-05 | Required | Reminders fire when the app is closed, in Doze, and after reboot (never verified with force-stop) | Emulator and watch verification | manual: emulator + physical watch |
| NOTIF-01 | Required | Notification channels are created only in `NotificationChannels` with approved IDs (`reminders`, `suggestions`) | Single channel registry | auto |
| NOTIF-02 | Required | Every `notify(` call checks notification permission or enabled state first | Prevents silent failures or security exceptions | auto |
| NOTIF-03 | Required | Suggestion notifications provide three reaction actions (`✓`, `X`, `?`), with `?` opening the app | Direct reaction buttons plus app entry point | auto |
| NOTIF-04 | Required | No `setFullScreenIntent` and no custom `RemoteViews` | Uses standard Wear OS notification styles | auto |
| NOTIF-05 | Required | Delivery windows, cooldowns, daily limits, and deduplication work identically while the app is closed | `WidgetRecommendation` batching and pacing | vectors + manual: emulator |

## 5. Stability, security and networking

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| SEC-01 | Required | Release builds enable R8 code and resource shrinking (`isMinifyEnabled = true`, `isShrinkResources = true`) | Configured in `wearos/app/build.gradle.kts` | auto |
| SEC-02 | Required | No secrets, keys, or signing files in the repository | Ignored in `.gitignore` and verified by `gitleaks` | auto |
| SEC-03 | Required | Every `PendingIntent` sets `FLAG_IMMUTABLE`; `FLAG_MUTABLE` is forbidden | Prevents intent hijacking | auto |
| SEC-04 | Required | Strict Gradle dependency verification via `wearos/gradle/verification-metadata.xml` | SHA-256 checksums for artifacts and metadata | auto |
| SEC-05 | Required | Only official Maven repositories (`google()`, `mavenCentral()`, `gradlePluginPortal()`); no `mavenLocal()`, `jcenter()`, or custom URLs | Supply-chain hygiene | auto |
| SEC-06 | Required | No `WebView` | Legal documents and UI render natively with Compose | auto |
| SEC-07 | Required | No `http://` string literals in shipped `main`/`prod` Kotlin code | HTTPS only in shipped builds | auto |
| SEC-08 | Required | No custom `TrustManager` or `HostnameVerifier` | Uses system TLS verification | auto |
| SEC-09 | Required | No `MODE_WORLD_*` file modes or external storage APIs | All app data stays inside private app storage | auto |
| SEC-10 | Required | Encrypted database key material is protected by `AndroidKeyStore` | Key wrapping via Keystore AES-GCM | auto |
| SEC-11 | Required | No crashes or ANRs under sustained interactive use | Verified on physical watch and test lab | manual: physical watch |
| NET-01 | Required | Production builds read `NUMA_API_URL` from the Gradle property `numa.apiUrl`, require `https://`, and embed no hardcoded production host in shipped code | Build-time server configuration in `wearos/app/build.gradle.kts` | auto |
| NET-02 | Required | Shipped code never sends an `Origin` header | Server rejects watch API requests carrying `Origin` with HTTP 403 | auto |
| NET-03 | Required | Numa authentication headers (`Authorization`, `X-Numa-Installation`) are attached only in `NumaHeaders` | Single header-assembly boundary | auto |
| NET-04 | Required | Every `/v1/` or `/v2/` route referenced by the client is declared in `contracts/api/openapi.json` | Prevents undocumented or stale endpoints | auto |
| NET-05 | Required | `answersFingerprint` serializes via `JsJson` for byte-for-byte compatibility with `JSON.stringify` | Verified by conformance vectors | auto + vectors |
| NET-06 | Required | Receivers, workers, tiles, and widgets perform no network calls | Foreground-only network access | auto |
| NET-07 | Required | The HTTP client configures explicit connect and read timeouts | 10 s connect; 160 s JSON read; 25 s audio read | auto |
| NET-08 | Required | Request bodies, headers, WAV payloads, and handling of HTTP 401, 409, and 429 match the server contract | Verified in `NumaApi` and integration tests | vectors + manual: emulator |

## 6. Architecture and build

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| ARCH-01 | Required | Included modules and module dependencies match `wearos/architecture/modules.json` | Single source of truth for the dependency graph | auto |
| ARCH-02 | Required | `:core:model` and `:core:domain` import no `android.*` or `androidx.*`; `:core:domain` never reads the system clock or default time zone directly | Pure Kotlin modules with injected clock and time zone | auto |
| ARCH-03 | Required | Dependency versions live only in `wearos/gradle/libs.versions.toml` with no dynamic ranges or `+` | Reproducible offline builds | auto |
| ARCH-04 | Required | Every Gradle module applies a `numa.*` convention plugin from `wearos/build-logic` | Centralizes SDK, Kotlin, Compose, lint, and test defaults | auto |
| ARCH-05 | Required | `applicationId = "net.maniacos.numa"` with no suffix in `prod` | `dev` adds `.dev` suffix only | auto |
| ARCH-06 | Required | Development tools and diagnostics live only in `src/dev` or `src/debug` | Excluded from `prodRelease` builds | auto |
| ARCH-07 | Required | Feature modules do not import other features, `:core:data`, or `:core:network` | Features depend only on domain interfaces | auto |
| ARCH-08 | Required | `minSdk = 33`, `targetSdk = 36` (>= 35), and `compileSdk = 37` | Configured in `NumaBuild.kt` | auto |

## 7. Generative AI

| ID | Level | Requirement | How Numa meets it | Check |
| --- | --- | --- | --- | --- |
| AI-02 | Required | Every screen displaying an AI-generated label includes an in-app «Reportar respuesta» action | `AiReportAction` component alongside AI disclosures | auto |
| AI-03 | Recommended | Tiles and suggestion notifications include a concise AI label | Short disclosure label on glanceable surfaces | auto |
| AI-04 | Required | User reports of AI output reach the operator for moderation | Handled by the server moderation workflow | manual: release bundle |
