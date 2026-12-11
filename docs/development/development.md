<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Development Guide

How to set up a local development environment, run the Numa server alongside the Wear OS app, and work with the repository's generators and quality checks.

## 1. Toolchain Requirements

| Component | Requirement | Notes |
| --- | --- | --- |
| JavaScript / TypeScript (`packages/core`, `server`, `tools`) | **Node.js 24** (see [`.nvmrc`](../../.nvmrc)) | Uses native TypeScript stripping and `node --test` |
| Wear OS (`wearos/`) | **JDK 21** + **Android SDK** (`android-37.2`) | Managed through the checked-in Gradle wrapper (`./gradlew`) |
| License compliance (recommended) | `reuse` CLI | Checks SPDX headers and [`REUSE.toml`](../../REUSE.toml) |
| Secret scanning (recommended) | `gitleaks` CLI | Scans working tree and git history for secrets |

## 2. Repository Setup

From the repository root:

```sh
npm ci
```

Verify the Node workspaces and repository checks immediately:

```sh
npm test
```

## 3. Running the Local Server

The server runs on Node.js 24 with local SQLite counters and requires no cloud accounts to boot:

```sh
cp server/.env.example server/.env
# Set SESSION_SECRET to a 32+ character random value:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm start -w server
curl http://127.0.0.1:8788/health
```

- Without `MODEL_PROVIDER`, health, sessions, and legal endpoints work while AI routes return `503 not_configured` so the watch gracefully falls back to manual input.
- [`server/.env.example`](../../server/.env.example) configures `LEGAL_BUNDLE_PATH=../legal/placeholder/bundle.json` for local development. Never publish a server with the development placeholder; see [`server/README.md`](../../server/README.md) for `--publication` bundle generation.
- Never commit `server/.env` or any API keys.

## 4. Building and Installing the Wear OS App

From `wearos/` (ensure `JAVA_HOME` points to JDK 21 and `ANDROID_HOME` points to your Android SDK):

```sh
cd wearos
./gradlew test lint assemble -Pnuma.apiUrl=https://api.example.invalid
```

### Build Flavors

| Variant | `applicationId` | API URL | Notes |
| --- | --- | --- | --- |
| `devDebug` | `net.maniacos.numa.dev` | `http://10.0.2.2:8788` (override via `-Pnuma.devApiUrl=...`) | Allows cleartext to emulator loopback only; enables `DevLog` |
| `prodDebug` | `net.maniacos.numa` | Required `-Pnuma.apiUrl=https://...` | Debuggable build targeting an HTTPS server |
| `prodRelease` | `net.maniacos.numa` | Required `-Pnuma.apiUrl=https://...` | R8 minification, resource shrinking, HTTPS-only |

### Dependency Verification and Offline Builds

Gradle verifies SHA-256 checksums for every resolved artifact against [`wearos/gradle/verification-metadata.xml`](../../wearos/gradle/verification-metadata.xml) (`SEC-04`). Once dependencies are cached in `~/.gradle`, builds and tests run completely offline with `--offline`:

```sh
./gradlew --offline test lint assemble -Pnuma.apiUrl=https://api.example.invalid
```

### Running on a Wear OS Emulator

1. Start the local server on `127.0.0.1:8788` (`npm start -w server`).
2. Boot a round Wear OS AVD (for example, a 192 dp small round or 227 dp large round emulator image).
3. Install and launch the `devDebug` APK:
   ```sh
   cd wearos
   ./gradlew :app:installDevDebug
   adb shell am start -n net.maniacos.numa.dev/net.maniacos.numa.app.MainActivity
   ```
4. Verify that the app reaches welcome/presentation cleanly and makes zero network requests prior to accepting the active server's legal notice.

Emulator checks confirm layout, navigation, and local logic; sensor accuracy, battery behavior, notification delivery under doze, and wrist haptics still require physical watch validation.

## 5. Generators and Maintenance Tools

Run from the repository root with Node 24:

| Command | Purpose |
| --- | --- |
| `node tools/conformance/run.mjs --check` | Verifies conformance vectors under `contracts/conformance/` match `packages/core` (omit `--check` to regenerate) |
| `node tools/legal/generate.mjs --check` | Verifies generated legal manifests match `legal/placeholder/documents.json` (`--publication` rejects drafts) |
| `node tools/check-wearos.mjs --ratchet` | Evaluates Wear OS quality rules against `wearos/` and enforces the ratchet |
| `node tools/check-wearos-guard.mjs --base main` | Verifies no Wear OS quality rules, lock entries, or ratchet items were weakened |
| `node tools/check-docs.mjs` | Validates internal Markdown links and heading anchors across documentation |

## 6. Agent Skills for Wear OS Work

The repository includes Apache-2.0 Wear OS and Play policy guidance under `.claude/skills/` (`wear-compose-m3`, `wear-widgets`, and `play-policy-insights`; see [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)). Contributors and coding assistants working on Wear Compose Material 3 screens, Wear tiles/widgets, or Play policy compliance can consult these skills directly alongside [Wear OS Quality Standards](../wear-os-quality-standards.md).

## 7. Licensing and Commit Hygiene

- Every new file must include an SPDX header matching its directory license (`AGPL-3.0-only` for `packages/core`, `server`, `tools`, `tests`; `MPL-2.0` for `wearos`; `Apache-2.0` for `contracts`; `CC-BY-4.0` for `docs`). See [LICENSING.md](../../LICENSING.md).
- Do not copy code across incompatible license boundaries without maintainer review.
- Use Conventional Commits in English and sign off every commit with `git commit -s` (see [CONTRIBUTING.md](../../CONTRIBUTING.md)).
