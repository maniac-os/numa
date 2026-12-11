<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: AGPL-3.0-only
-->

# Numa server

The HTTP API the Numa watch app talks to: onboarding, persona, reminders, dictation, the widget,
conversation memory, recommendations and the day plan. It runs on Node.js 24 with SQLite and can be
self-hosted. The routes and payloads are specified in [`contracts/api/openapi.json`](../contracts/api/openapi.json).

## Quick start

```sh
npm ci                                   # from the repository root
cp server/.env.example server/.env       # set SESSION_SECRET at least
npm start -w server                      # http://127.0.0.1:8788
curl http://127.0.0.1:8788/health        # {"service":"numa","status":"ok"}
```

Without a model provider the server still starts: sessions, health and legal pages work, and AI routes
answer `503 not_configured` so the watch falls back to manual input.

## Configuration

Everything is configured through environment variables; [`.env.example`](.env.example) lists them all.

| Area | Variables | Notes |
| --- | --- | --- |
| Required | `SESSION_SECRET` | 32 characters or more. Signs session tokens and pseudonymises quota keys. |
| Network | `HOST`, `PORT`, `PUBLIC_HOST`, `TRUSTED_PROXY_HEADER` | Defaults to `127.0.0.1:8788`. Requests with an `Origin` header are refused. |
| Storage | `NUMA_DATA_DIR` | Defaults to `server/data/`. |
| Legal | `LEGAL_BUNDLE_PATH` | Without it, `/privacy` and `/terms` answer 503 and memory consent cannot be verified. |
| Model | `MODEL_PROVIDER`, `OPENAI_*`, `BEDROCK_*` | `openai` works with any OpenAI-compatible Chat Completions API that supports JSON schema output and tool calls. |
| Dictation | `SPEECH_PROVIDERS`, `TRANSCRIBE_REGION`, `OPENAI_STT_*` | Providers are tried in order until one answers. |
| Quotas | `DAILY_CALLS`, `DAILY_SPEECH_SECONDS`, `NETWORK_FACTOR`, `QUOTA_TIME_ZONE`, `GLOBAL_DAILY_CALLS` | Per-installation values outside their safe bounds fall back to the defaults; `GLOBAL_DAILY_CALLS` must be 1–1000. |
| External tools | `WEATHERAPI_API_KEY`, `GEOAPIFY_API_KEY`, `BRAVE_SEARCH_API_KEY`, `TAVILY_API_KEY` | Each tool is offered to the agents only when its key is set. |

The client never chooses a provider, model or key: the server injects them per request.

### Legal bundle

`LEGAL_BUNDLE_PATH` points to a JSON file with `manifest`, `privacy` and `terms`, and optionally
`archive`: earlier bundles whose acceptance stays valid. The manifest carries the document versions and
hashes the watch shows when the person accepts; the server only accepts memory requests that cite the
current bundle or one in the archive. Each operator publishes its own documents.

[`tools/legal/generate.mjs`](../tools/legal/generate.mjs) builds the bundle from a documents source that
follows [`legal/schema.json`](../legal/schema.json), and writes the manifests the clients cite to
`packages/core` and `wearos`. Build the server bundle and the clients from the same source, or acceptances will not
match. [`.env.example`](.env.example) points to the development placeholder in `legal/placeholder/`,
which names no operator and is always a draft; for a public server, generate your own bundle with
`--publication`, which refuses drafts, pending operator fields and material versions used by a draft:

```sh
node tools/legal/generate.mjs --source my-legal/documents.json --out my-legal --publication
```

## What the server keeps

- **Nothing personal.** Profiles, memory and context live on the watch and travel with each request.
  The server does not store request or model content and does not log it: logs hold the route, status,
  error code and, for agent steps, the step number and tool name.
- **Short-lived counters.** Daily quotas keyed by a salted hash of the installation identifier and of
  the network address, turn reservations, and external provider credits. Rows of past days are purged at
  start and every six hours.

## Security notes

- Bind to loopback and terminate TLS in a reverse proxy. Set `PUBLIC_HOST` and `TRUSTED_PROXY_HEADER`
  there; any client-supplied `X-Numa-Client-IP` header is discarded.
- Only the routes in the contract exist; anything else answers 404. Every response carries `no-store`,
  `nosniff`, HSTS and `no-referrer` headers.
- A public server spends its operator's model and tool credits. Size the quotas to your budget.

## External data

Place and route results come from Geoapify, built on OpenStreetMap data (© OpenStreetMap contributors,
ODbL); weather from WeatherAPI.com; web results from Brave Search or Tavily. Results carry their source
and attribution through to the watch.

## Development

```sh
npm test -w server     # unit and HTTP tests, no network or keys needed
npm run check -w server
```

Source layout: `src/api/` (v1 and v2 routes), `src/router.mjs`, `src/providers/` (model, speech and
metering), `src/recommendation/`, `src/day-plan/`, `src/memory/`, `src/external/`, `src/persona/`,
`src/node/` (HTTP server and SQLite), and `migrations/`. Shared domain logic comes from
[`packages/core`](../packages/core).
