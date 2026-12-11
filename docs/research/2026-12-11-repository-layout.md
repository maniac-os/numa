<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Repository layout and community files

- **Date:** 2026-12-11
- **Status:** Complete. Its decisions are applied in the repository root, `brand/`, `docs/` and the code of conduct.
- **Question:** Does the repository root hold more than comparable open source projects do? How should `docs/` grow so people and agents can find things? How long should the code of conduct be?

## Method

The root of 30 large open source projects was listed through the GitHub contents API:

> kubernetes, vscode, react, rust, node, go, flutter, electron, home-assistant/core, immich, mastodon, Signal-Android, bitwarden/clients, nextcloud/server, ollama, supabase, next.js, tauri, deno, n8n, grafana, open-webui, element-web, nowinandroid, thunderbird-android, mattermost, cal.com, excalidraw, uv, zed.

For each one we recorded the visible folders and files in the root, where the community files live (root, `.github/` or absent), the size of the code of conduct and the layout of the documentation folder. To check the `DCO` file, 10 projects that require a sign-off were also listed: linkerd2, kubevirt, fluent-bit, cri-o, containerd, etcd, harbor, jaeger, opentofu and backstage.

## Findings

| Measure | Sample | Numa before |
|---|---|---|
| Visible folders in the root | median 9, range 5–39 | 11 |
| Visible files in the root | median 17.5 | 14 |

| File | Present in the root | Precedent |
|---|---|---|
| `README`, `LICENSE` | 30, 29 | Universal |
| `CONTRIBUTING` | 26 (3 more in `.github/`) | Universal |
| `AGENTS.md` | 20 | Common and growing |
| `CODE_OF_CONDUCT` | 16 (3 more in `.github/`) | Common |
| `SECURITY` | 16 | Common |
| `AUTHORS` | 4 | flutter, mastodon, nextcloud, element-web, plus moby and reuse-tool |
| `LICENSING` / `NOTICE` / third-party notices | grafana `LICENSING.md`; vscode `ThirdPartyNotices.txt`; several `NOTICE` | Projects with more than one license or bundled code |
| `DCO` | 0 of 30, but 4 of the 10 sign-off projects | linkerd2, etcd, jaeger, backstage |
| Trademark policy | 0 of 30 | Kept outside the code repository, or with the brand assets |

**Codes of conduct.** Projects with a short file point to a shared text: Rust (131 bytes), Go (95), Node (203), Deno (282), Zed (142), Nextcloud (1 KB). Full copies of the Contributor Covenant run from 3 to 12 KB.

**Documentation for agents.** Deno's `doc/README.md` is written for both people and AI agents: it says what to read first and how to edit. Thunderbird for Android groups `docs/` in folders by area. Flutter's index is organized by task.

## Decisions

- **Root folders stay.** The count is within the usual range and each folder has one role. `brand/` has a precedent in Kubernetes' `logo/`. `web/` reserves a planned component.
- **Root files stay,** except the trademark policy, which moves to [`brand/TRADEMARKS.md`](../../brand/TRADEMARKS.md) next to the assets it governs. `DCO` stays: projects that require a sign-off commonly keep it.
- **The code of conduct is short and in our own words,** with the Contributor Covenant 2.1 for anything it does not cover.
- **`docs/` is organized by purpose,** with an [index](../README.md) for people and agents and a check that every document is listed in it. [Architecture](../architecture.md), the [Wear OS quality standards](../wear-os-quality-standards.md) and [permissions](../permissions.md) keep their paths because the Wear OS quality rules read them.
