# Numa for Wear OS

Wear OS application written in Kotlin with Wear Compose Material 3 (`net.maniacos.numa`). Domain models under
`:core:model` reproduce the rules of [`packages/core`](../packages/core) and are verified against the vectors in
[`contracts/conformance`](../contracts/conformance).

## Requirements

- JDK 21 (for example `/usr/lib/jvm/java-21-openjdk`).
- Android SDK with platform `android-37.2`.

## Build, test and install

From `wearos/`:

```sh
./gradlew test lint assemble -Pnuma.apiUrl=https://api.example.invalid
```

Building any `prod` variant requires `-Pnuma.apiUrl=https://...`.

The `dev` flavor defaults to `http://10.0.2.2:8788` (the Android emulator loopback to a local server started with
`npm start -w server`; see [`server/README.md`](../server/README.md)) and can be overridden with `-Pnuma.devApiUrl=...`:

```sh
./gradlew :app:assembleDevDebug :app:testDevDebugUnitTest
./gradlew :app:installDevDebug
./gradlew :app:installProdDebug -Pnuma.apiUrl=https://api.example.invalid
```

## Variants

- `prodRelease`: release build with R8 minification and resource shrinking, `applicationId` `net.maniacos.numa`, HTTPS-only network security config, and required `numa.apiUrl`.
- `prodDebug`: debuggable build against `numa.apiUrl`.
- `devDebug` / `devRelease`: `applicationId` `net.maniacos.numa.dev`, development logging enabled, cleartext HTTP allowed only for `10.0.2.2`.

## Module map

See [`architecture/modules.json`](architecture/modules.json) for the full dependency graph.

```text
app/                     MainActivity, AppGraph, NumaApp, IntentRouter, flavors
core/model               Pure Kotlin models and JS semantics matching packages/core
core/domain              Domain use cases and repository interfaces (skeleton)
core/designsystem        Wear Material 3 theme, tokens, components, motion and haptics
core/navigation          Navigation3 NavKey routes and NumaNavHost
core/data                Encrypted persistence and repositories (skeleton)
core/network             Server HTTP client and session (skeleton)
core/platform            Permissions, sensors, alarms, notifications and DevLog
core/testing             ConformanceRunner and test doubles (test-only)
feature/*                Feature modules (onboarding implemented; others are skeletons)
surface/tile             TileService and Wear Glance widget (skeleton)
```
