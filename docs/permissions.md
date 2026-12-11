<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Wear OS Permissions Matrix

This document specifies every Android permission Numa's Wear OS app uses or is designed to use: when and where it is requested, its preconditions, denial behavior, revocation handling, and local data purge rules.

> **Current state:** the app manifest declares only `RECEIVE_BOOT_COMPLETED`. The other permissions below belong to features that are not implemented yet (see [Architecture](architecture.md#implementation-status)); each one is declared together with the feature that needs it.

Rule `PERM-06` in [Wear OS Quality Standards](wear-os-quality-standards.md#4-permissions-and-privacy) enforces that **every runtime permission declared in the manifest appears in section 1 below** using its full Android permission name.

## 1. Runtime permissions

**Shared precondition:** active legal acceptance enforced by `LegalGate` (`hasLegalAcceptance` against the server's active legal bundle). Before acceptance, Numa requests no runtime permissions, registers no sensors, and makes no network requests.

| Group | Android permission | Request screen | Additional precondition | If denied | Revocation and data purge |
| --- | --- | --- | --- | --- | --- |
| `PERM-activity` | `android.permission.ACTIVITY_RECOGNITION` | Recommendations context intro (`activity` step) and Settings permissions toggle | None | Activity source is skipped; suggestions continue without movement indicators | Checked in `onStart` and on the 60 s foreground cycle; revoking purges stored activity observations |
| `PERM-pulse` | `android.permission.BODY_SENSORS` (`maxSdkVersion="35"`) and `android.permission.health.READ_HEART_RATE` (API 36+) | Recommendations context intro (`pulse` step), **after** explicit in-app pulse authorization | Recorded health consent (`health = true`) in the legal consent ledger | Pulse context is skipped | Revoking discards cached pulse windows; withdrawing in-app consent stops collection without revoking the OS permission |
| `PERM-location` | `android.permission.ACCESS_COARSE_LOCATION` and `android.permission.ACCESS_FINE_LOCATION` (**requested together in one dialog**) | Recommendations context intro (`location` step) and Settings toggle; location-help screen if watch location is turned off | None | No location: suggestions omit place context; coarse-only: probable stays are disabled | Losing coarse location purges stored coarse areas; losing fine location purges stored stays |
| `PERM-microphone` | `android.permission.RECORD_AUDIO` | On tapping the microphone control (interview, reminders, memory, day plan) | AI processing accepted | Shows microphone overlay offering permission review or continuing by typing | If revoked mid-recording, cancels capture cleanly and falls back to text input |
| `PERM-notifications` | `android.permission.POST_NOTIFICATIONS` | Onboarding suggestion-window selection, first reminder creation, or day-plan notification toggle | None | Reminders still save locally while warning that notifications will not appear | Checked before every `notify(` call (`NOTIF-02`) |

## 2. Special access and normal permissions

| Group | Android permission | Type / timing | If denied | Notes |
| --- | --- | --- | --- | --- |
| `PERM-reminder` | `android.permission.SCHEDULE_EXACT_ALARM` | Special access («Alarms & reminders»), requested on first reminder when `canScheduleExactAlarms()` is false after an in-app explanation | Falls back to a 10-minute inexact `setWindow` alarm with a user notice | Revoking exact alarm access terminates the process and cancels exact alarms; `RescheduleReceiver` reschedules active reminders as inexact alarms |
| `PERM-reminder` | `android.permission.RECEIVE_BOOT_COMPLETED` | Normal | — | Reschedules reminders and prepared suggestions after device reboot (`ALARM-03`) |
| `PERM-system` | `android.permission.INTERNET`, `android.permission.ACCESS_NETWORK_STATE`, `android.permission.VIBRATE` | Normal | — | `VIBRATE` is accessed solely through `NumaHaptics` (`A11Y-04`), disabled by default |

## 3. Forbidden permissions

Rule `PERM-02` forbids declaring any of the following in the app manifest or merged release manifest (`tests/wearos/policy/permissions.json`):

- `ACCESS_BACKGROUND_LOCATION`
- `USE_EXACT_ALARM`
- `FOREGROUND_SERVICE*`
- `health.READ_HEALTH_DATA_IN_BACKGROUND`
- `BODY_SENSORS_BACKGROUND`
- `USE_FULL_SCREEN_INTENT`
- `SYSTEM_ALERT_WINDOW`
- `QUERY_ALL_PACKAGES`
- `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`
- `WAKE_LOCK`
- `HIGH_SAMPLING_RATE_SENSORS`
- Account, contact, phone, and external-storage permissions (`GET_ACCOUNTS`, `READ_CONTACTS`, `WRITE_CONTACTS`, `READ_PHONE_STATE`, `READ_PHONE_NUMBERS`, `CALL_PHONE`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `MANAGE_EXTERNAL_STORAGE`, `READ_MEDIA_*`)

If a transitive dependency adds any disallowed permission, remove it explicitly in `wearos/app/src/main/AndroidManifest.xml` with `tools:node="remove"`.

## 4. Changing permissions

Adding, removing, or reclassifying any permission requires updating `docs/permissions.md`, `tests/wearos/policy/permissions.json`, and `wearos/app/src/main/AndroidManifest.xml` together, along with a privacy review per [AGENTS.md](../AGENTS.md#5-legal-documents-of-the-service).
