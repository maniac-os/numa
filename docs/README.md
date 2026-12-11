<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Numa documentation

Documentation for the people and AI agents who work on Numa. [`AGENTS.md`](../AGENTS.md) holds the rules every change follows and [`CONTRIBUTING.md`](../CONTRIBUTING.md) the contribution workflow; this index says where each piece of knowledge lives. Read [Architecture](architecture.md) first.

## Where to start

| Task | Read |
|---|---|
| Set up the repository, run the server and the watch app | [Development guide](development/development.md) |
| Run the tests, conformance vectors and quality checks | [Testing guide](development/testing.md) |
| Understand how the parts fit together and what exists today | [Architecture](architecture.md) |
| Change what Numa does for people | [Functional specification](product/functional-spec.md) |
| Change a watch screen or component | [Design system](design/design-system.md) and [Wear OS quality standards](wear-os-quality-standards.md) |
| Add or change an Android permission | [Permissions](permissions.md) |
| Change the agents, memory or external tools | [Agent and memory architecture](engineering/agent-and-memory.md) |
| Change the watch-server API | [API](engineering/api.md) and the [conformance vectors](../contracts/conformance/README.md) |

## Map

| Location | Holds | Documents |
|---|---|---|
| `docs/` top level | Canonical references. The Wear OS quality rules read these paths, so they do not move | [Architecture](architecture.md), [Wear OS quality standards](wear-os-quality-standards.md), [Permissions](permissions.md) |
| `product/` | What Numa does for people: behavior, flows and their rules | [Functional specification](product/functional-spec.md) |
| `design/` | Visual and interaction design, tokens and brand usage | [Design system](design/design-system.md) |
| `engineering/` | How the parts work inside: agents, memory, API and data | [Agent and memory architecture](engineering/agent-and-memory.md), [API](engineering/api.md) |
| `development/` | Setting up, building, testing and tooling | [Development guide](development/development.md), [Testing guide](development/testing.md) |
| `operations/` | Self-hosting, deployment and server configuration | Created with its first document |
| `release/` | Versions, store publication and release checklists | Created with its first document |
| `decisions/` | Architecture decision records, one decision per file | Created with its first document |
| `plans/` | Proposals and roadmaps for work that is not built yet | Created with its first document |
| `research/` | Dated investigations with their sources | [Repository layout and community files](research/2026-12-11-repository-layout.md) (2026-12-11) |
| `archive/` | Superseded documents kept for context | Created with its first document |

Each component's README (`server/`, `packages/core/`, `wearos/`, `contracts/`, `web/`) covers its own commands and structure; this folder covers what spans components.

## Conventions

- **One topic, one document.** Extend the document that covers a topic before creating a new one, and add every new document to this index.
- **Say what exists.** Use the present tense only for what the code does today and mark anything else as planned. A document never describes an unbuilt feature as working.
- **Change docs with the code.** A pull request that changes behavior also updates the documents that describe it.
- **Dated documents.** Research (`research/YYYY-MM-DD-topic.md`) and decisions (`decisions/NNNN-short-title.md`) start with their date and status. They are not rewritten later: a newer document supersedes them and links back. They explain why; the rules live in `AGENTS.md`, the references and the code.
- **Plans** start with a status line and track their steps as checkboxes, ticked in the pull request that delivers each step, with a link to its evidence.
- **Names and links.** Lowercase kebab-case file names and relative links. When a file moves, fix every link and anchor that points to it.
- **Language and license.** English, quoting product content in Spanish (Mexico) where needed. Every document starts with the CC-BY-4.0 SPDX header shown at the top of this file.
- **Check before committing:** `node tools/check-docs.mjs` verifies every local link and anchor, and that every document in `docs/` is listed in this index.
