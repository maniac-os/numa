<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Third-Party Notices

This repository includes or depends on third-party software, documentation, and optional external data services. Full license texts for checked-in components live in [`LICENSES/`](LICENSES/) and [`REUSE.toml`](REUSE.toml).

## 1. Bundled Third-Party Files

| Component | Repository Path | Copyright | License |
| --- | --- | --- | --- |
| Gradle Wrapper | `wearos/gradlew`, `wearos/gradlew.bat`, `wearos/gradle/wrapper/gradle-wrapper.jar` | Gradle Inc. and the original Gradle authors | Apache-2.0 |
| Wear OS and Google Play Agent Skills (`wear-compose-m3`, `wear-widgets`, `play-policy-insights`) | `.claude/skills/` (each skill preserves its `LICENSE.txt`) | Google LLC | Apache-2.0 |
| Code of Conduct (adapted from Contributor Covenant) | `CODE_OF_CONDUCT.md` | Contributor Covenant contributors | CC-BY-4.0 |
| Developer Certificate of Origin 1.1 | `DCO` | 2004, 2006 The Linux Foundation and its contributors | `LicenseRef-DCO` |

## 2. Optional External Data Attributions

When a server operator configures external context providers in `server/.env` (see [`server/README.md`](server/README.md)), results carry their source attribution through to the watch:

- **Geoapify & OpenStreetMap:** Place search, place details, and route estimates use Geoapify built on OpenStreetMap data — © OpenStreetMap contributors, available under the Open Database License (ODbL).
- **WeatherAPI:** Weather observations and hourly forecasts are provided by WeatherAPI.com.
- **Brave Search / Tavily:** Public web event queries are provided by Brave Search (and optionally Tavily when configured as fallback).

## 3. Direct Runtime and Test Dependencies

All direct dependencies are compatible with the license of their destination ([`LICENSING.md`](LICENSING.md)); `wearos/` contains no GPL or AGPL dependencies.

### Server (`server/`)

| Dependency | License |
| --- | --- |
| `@aws-sdk/client-bedrock-runtime` | Apache-2.0 |
| `@aws-sdk/client-transcribe-streaming` | Apache-2.0 |

### Wear OS (`wearos/`)

| Dependency Group | Scope | License |
| --- | --- | --- |
| AndroidX (`compose`, `wear.compose`, `navigation3`, `activity`, `core-splashscreen`, `lifecycle`) | Runtime / UI | Apache-2.0 |
| Kotlin standard library, `kotlinx-coroutines`, `kotlinx-serialization` | Runtime | Apache-2.0 |
| Android Gradle Plugin, Kotlin Gradle Plugin | Build | Apache-2.0 |
| JUnit Jupiter / Platform | Test only | EPL-2.0 |
| JUnit 4 | Test only | EPL-1.0 |
| Robolectric | Test only | MIT |
| Roborazzi | Test only | Apache-2.0 |
