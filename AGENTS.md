# Guidelines for agents and contributors

Numa is an open source AI agent for smartwatches: it suggests and helps without competing for the user's attention. These rules apply to every change, whether a person or an AI agent writes it.

## 1. Repository layout

| Location | Content | License |
|---|---|---|
| `packages/core/` | Domain logic in TypeScript: the reference implementation shared by the server and the web app | AGPL-3.0-only |
| `server/` | HTTP API, agents, prompts and providers | AGPL-3.0-only |
| `web/` | Web app (planned) | AGPL-3.0-only |
| `wearos/` | Wear OS app (Kotlin, Wear Compose Material 3) | MPL-2.0 |
| `contracts/` | Public watch-server API and conformance vectors | Apache-2.0 |
| `legal/` | Legal bundle schema and development placeholder | AGPL-3.0-only |
| `tools/`, `tests/` | Generators, checks and quality rules | AGPL-3.0-only |
| `docs/` | Developer documentation; start at its [index](docs/README.md) | CC-BY-4.0 |
| `brand/` | Logo and mascot masters and the [trademark policy](brand/TRADEMARKS.md) | Not licensed |
| `.claude/skills/` | Agent skills for Wear OS and Google Play, distributed by Google | Apache-2.0 |

## 2. Language

- **English** for code, identifiers, comments, documentation, tests, commit messages and pull requests.
- **Product content stays in Spanish (Mexico) for now:** UI strings, agent prompts and user-facing API messages. Localization will follow the device language in a later change. Do not translate product content as part of unrelated work.

## 3. Licensing

The map is in [LICENSING.md](LICENSING.md); the per-file source of truth is [REUSE.toml](REUSE.toml).

- **New source files carry an SPDX header** with the identifier of their location (`SPDX-FileCopyrightText: 2026 The Numa Authors` and `SPDX-License-Identifier: …`).
- **Do not move code between locations with different licenses** without maintainer approval. Moving AGPL code into `contracts/`, `sdk/` or `wearos/` relicenses it.
- **Third-party code** must have a license compatible with its destination ([table](LICENSING.md#third-party-components)); `wearos/` **never** accepts GPL or AGPL. Every third-party component keeps its notices and is listed in `THIRD_PARTY_NOTICES.md`.
- **A license text enters `LICENSES/` with the first file that uses it**, so `reuse lint` never reports unused licenses.
- **Changes that need explicit maintainer approval, in a separate commit without app code:** `LICENSE`, `LICENSES/`, `REUSE.toml`, `LICENSING.md`, `brand/TRADEMARKS.md`, `CONTRIBUTING.md`, the DCO rule or any license. The texts in `LICENSE`, `LICENSES/*.txt` and `DCO` are official and copied verbatim.
- **AGPL section 13:** every networked instance with changes, the official service included, offers the source code it runs. Never deploy unpublished code.

## 4. Commits, sign-off and authorship

- Modular commits: one goal each, building and passing their tests. Separate features, fixes, configuration and documentation.
- [Conventional Commits](https://www.conventionalcommits.org) in English with lowercase types: `feat(core): add evolving memory model`.
- **DCO sign-off:** every commit has a `Signed-off-by` line. It certifies a **person**: an agent only uses `git commit -s` when that person asks for it after reviewing the change, and never signs off for anyone else.
- Keep the configured Git identity of the human author; never change it to attribute work to an agent.
- **No AI agent is listed as a co-author:** no `Co-authored-by` trailers or equivalent signatures for Claude, Anthropic or any other agent, in commits or pull request descriptions. Mandatory third-party attributions stay.
- Creating remote repositories, pushing, tagging or publishing are visible actions: only when a maintainer asks.

## 5. Legal documents of the service

The licenses cover the **code**. The **official service** (the Numa cloud, the demo and the official app builds that connect to them) has its own privacy notice and terms.

- **Prior approval required:** do not create, modify, regenerate or publish legal texts (privacy notices, terms, consent texts, legal bundles) without a maintainer's explicit approval for that specific change.
- **The official texts do not live in this repository.** It contains the machinery (schema, generator, versions, consent receipts, acceptance flow, per-server bundle) and a development placeholder **without personal data**.
- **Each server presents its own texts.** The official service presents the maniacOS texts; a self-hosted instance presents its operator's. **The code never defaults to the maniacOS texts** on an instance that is not the official one.
- **Service terms never restrict the rights the code licenses grant**, for example by forbidding reverse engineering or modification of the app.
- **Review with every integration:** when a provider is added, enabled, replaced or changed, assess whether the data, purposes, recipients, permissions, retention, international transfers or consent change, and record the result even when no text changes.
- **Material vs. editorial changes:** widening data, purposes or recipients is material and requires renewed acceptance before it is enabled; rewording is editorial.
- Never present future or disabled providers as current processing, and never collect consent in advance for them.

## 6. Privacy

- No network, sensors or location before the user accepts the notice that applies to their server.
- Privacy guarantees are enforced **in code**, not only in prompts: a prompt is not a security boundary.
- AI-generated content is labeled as such.
- Memory belongs to the user: they can view, correct, delete and export it.

## 7. Brand

"Numa", "maniacOS", the logo and the mascot are not licensed ([trademark policy](brand/TRADEMARKS.md)). Brand assets live in `brand/` or in the paths `REUSE.toml` marks as `LicenseRef-Numa-Brand`. Third-party builds must not present themselves as official.

## 8. Secrets and personal data

- Never commit keys, tokens, certificates, signing profiles, `.env` files, access codes or real personal data.
- Fixtures use fictional people and public places.
- Do not reference private repositories, internal planning, team decisions or personal details in code, comments, docs or commit messages. Write for a new contributor.

## 9. Quality

- Never weaken tests, quality rules or CI to make a change pass. Changes to quality rules, their lock and ratchet files, or workflows need maintainer review.
- Add or update focused tests for changed logic and run the relevant suite.
- Distinguish emulator evidence from checks that need a physical watch.

## 10. Build and test

Use Node 24 (`.nvmrc`). Commands are documented here as each component is added.

| Component | Install | Test |
| --- | --- | --- |
| `packages/core` | `npm ci` | `npm test -w packages/core` |
| `server` | `npm ci` | `npm test -w server` |
| `contracts/` | `npm ci` | `node --test 'tests/contracts/*.test.mjs'` |
| `contracts/conformance` | `npm ci` | `node tools/conformance/run.mjs --check` (without `--check` it regenerates) |
| `legal/` | `npm ci` | `node tools/legal/generate.mjs --check` (without `--check` it regenerates; `--publication` refuses drafts) |
| `wearos/` | JDK 21 and the Android SDK | `cd wearos && ./gradlew test lint assemble -Pnuma.apiUrl=https://api.example.invalid` |
| `docs/` and other Markdown | none | `node tools/check-docs.mjs` |

`npm test` at the root runs the tests of every workspace and everything under `tests/`.

## 11. Documentation

Start at the [documentation index](docs/README.md): it maps each folder, says what to read for each task and sets the conventions. [Architecture](docs/architecture.md) is the best first read.

- Update the documents that describe a behavior in the same change that modifies it, and list every new document in the index.
- Put a new document in the folder that matches its purpose; extend an existing document before creating another.
- Use the present tense only for what the code does today and mark planned work as planned.
- Research and decisions are dated and not rewritten: a newer document supersedes them. They explain why; they do not give instructions.
- `docs/architecture.md`, `docs/wear-os-quality-standards.md` and `docs/permissions.md` keep their paths because the Wear OS quality rules read them.
- Run `node tools/check-docs.mjs` after adding, editing or moving any Markdown file.
