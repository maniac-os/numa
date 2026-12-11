<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Testing Guide

Numa enforces behavior across TypeScript, Node.js, Kotlin, and Wear OS through deterministic unit tests, cross-language conformance vectors, an automated Wear OS static quality engine, and build-time lint checks.

## 1. Test Suites at a Glance

Run from the repository root with Node 24:

| Suite | Command | What it verifies |
| --- | --- | --- |
| All JS/TS workspaces & repo checks | `npm test` | Runs `packages/core`, `server`, `tests/contracts/`, `tests/conformance/`, and `tests/wearos/` |
| Core domain logic | `npm test -w packages/core` | Pure TypeScript domain rules (memory, context, consent, onboarding, day plan, recommendations, reminders, audio WAV) |
| HTTP server | `npm test -w server` | Routes, sessions, quotas, rate limiting, external tool boundaries, agents, SQLite storage (no network or API keys required) |
| API contracts | `node --test 'tests/contracts/*.test.mjs'` | Consistency between `contracts/api/openapi.json` and `server/src/router.mjs` |
| Conformance vectors | `node tools/conformance/run.mjs --check` | Ensures `contracts/conformance/` matches `packages/core` byte-for-byte |
| Legal generator | `node tools/legal/generate.mjs --check` | Ensures generated legal manifests match `legal/placeholder/documents.json` |
| Wear OS quality engine | `node --test 'tests/wearos/*.test.mjs'` | Kotlin/XML/TOML lexers, rule metadata, mutation self-tests, guard integrity, and live `wearos/` check |
| Wear OS quality CLI | `node tools/check-wearos.mjs --ratchet` | Evaluates all 76 Wear OS standards rules against `wearos/` with ratchet enforcement |
| Wear OS Android & JVM tests | `cd wearos && ./gradlew test lint assemble -Pnuma.apiUrl=https://api.example.invalid` | Kotlin unit tests, conformance verification, Compose/Robolectric tests, Android Lint, and APK assembly |
| Documentation links | `node tools/check-docs.mjs` | Checks internal Markdown file links and heading anchors |
| Licensing & secrets | `reuse lint` and `gitleaks dir --no-banner --redact .` | SPDX headers / `REUSE.toml` compliance and zero committed secrets |

## 2. Cross-Language Conformance Vectors

Domain rules authored in [`packages/core`](../../packages/core/README.md) are compiled into deterministic JSON test vectors under [`contracts/conformance/`](../../contracts/conformance/README.md):

1. `node tools/conformance/run.mjs` runs `packages/core` against canonical inputs and writes expected outputs under `contracts/conformance/` (use `--check` in CI to verify zero drift).
2. `wearos/core/testing` (`ConformanceRunner.kt`) reads `../contracts/conformance/` during `./gradlew :core:testing:test` and asserts byte-exact equivalence in Kotlin — covering JSON serialization (`JsJson`), WAV headers, profile answer fingerprints, spatial bounds, legal consent state machines, memory limits, day plan schedules, and recommendation feeds.

When modifying shared domain behavior, update `packages/core`, regenerate vectors with `node tools/conformance/run.mjs`, and update the corresponding Kotlin implementation under `wearos/core/model` so both suites stay green.

## 3. Wear OS Quality Engine, Lock, Ratchet, and Guard

The static quality engine in [`tests/wearos/`](../../tests/wearos/) enforces [Wear OS Quality Standards](../wear-os-quality-standards.md) automatically on every change:

- **Rules (`tests/wearos/rules/`):** 76 automated checks across 12 areas (`UI`, `NAV`, `A11Y`, `MAN`, `PERM`, `PRIV`, `ALARM`, `NOTIF`, `SEC`, `NET`, `ARCH`, `AI`) powered by dedicated Kotlin, XML, and TOML lexers (`tests/wearos/lib/`).
- **Self-test mutations (`tests/wearos/rules.selftest.test.mjs`):** Runs every rule against a minimal compliant fixture project (`tests/wearos/fixtures/project/`) and applies targeted mutations (`tests/wearos/fixtures/mutations.mjs`) to prove each rule catches regressions.
- **Lock file (`tests/wearos/rules.lock.json`):** Pins the minimum rule count, required level, and SHA-256 content hash of every rule. Intentional rule additions or refinements update the lock via `node tools/check-wearos.mjs --update-lock`.
- **Ratchet (`tests/wearos/ratchet.json`):** Lists every rule currently passing on `wearos/`. Running `node tools/check-wearos.mjs --ratchet` fails if any ratcheted rule regresses to `fail` or `pending`, while allowing unimplemented future-module rules to remain `pending` until their modules land.
- **Merged manifest verification:** Release CI also runs `check-wearos.mjs --ratchet --merged <path-to-merged-prodRelease-AndroidManifest.xml>` so transitive library permissions, exported components, and manifest attributes are audited after Gradle manifest merging.
- **Integrity guard (`tools/check-wearos-guard.mjs`):** Compares the current branch against a base commit (`--base <ref>`) and flags any weakening of rules, lock entries, ratchet items, standards tables, `wearos/architecture/modules.json`, or Wear OS CI workflows. Never weaken rules or ratchet files to make a PR pass.

## 4. Wear OS Unit, UI, and Screenshot Tests

- **Pure JVM modules (`:core:model`, `:core:domain`):** Run without Android framework dependencies (`ARCH-02`), making them fast and deterministic.
- **Compose UI & Robolectric tests:** Exercise screens (`BootScreen`, `WelcomeScreen`, `PresentationScreen`), state machines, navigation, and round-display layouts on JVM via Robolectric.
- **Visual and font-scale coverage:** Feature screens provide `@PreviewFontScale` previews (`UI-10`) and support Roborazzi visual regression checks via the `numa.android.screenshot` convention plugin across small (`192 dp`), large (`227 dp`) and reference (`233 dp`) round watch viewports.

## 5. Emulator Evidence vs. Physical Watch Verification

Keep automated, emulator, and hardware evidence clearly separated in test reports and pull requests:

| Check Category | JVM / Robolectric | Wear OS Emulator | Physical Watch |
| --- | --- | --- | --- |
| Domain & conformance logic | Authoritative | — | — |
| Static quality rules & manifest merge | Authoritative | — | — |
| Compose layout, round clipping, font scale | Verified (Robolectric / previews) | Verified visually | Final confirmation |
| Pre-consent zero-network & local server flow | Static rule `PRIV-01` (pending until `LegalGate` exists) | End-to-end with `devDebug` and a local server | Final confirmation |
| Real sensors (heart rate, steps, GPS accuracy) | Stubbed / unavailable | Simulated only | **Required** |
| OLED contrast in sunlight & bezel legibility | Token contrast math only | Approximate | **Required** |
| Doze alarms, reboot rescheduling, notifications | Logic / receiver unit tests | Partial | **Required** |
| Battery impact & wrist haptics | Not measurable | Not measurable | **Required** |
