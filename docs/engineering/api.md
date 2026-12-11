<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Numa HTTP API

Every Numa server exposes the same public HTTP contract so official and self-hosted deployments interoperate with the watch app.

- **Machine-readable specification:** [`contracts/api/openapi.json`](../../contracts/api/openapi.json) (OpenAPI 3.1.0, Apache-2.0)
- **Byte-exact test vectors:** [`contracts/conformance/`](../../contracts/conformance/README.md) (JSON serialization, WAV framing, profile fingerprint, domain calculations)
- **Server router implementation:** [`server/src/router.mjs`](../../server/src/router.mjs)

## 1. Base URL and Transport Security

- **No hardcoded host:** Release watch builds receive the server origin at build time via `-Pnuma.apiUrl=https://...` and enforce `https://` (`NET-01`, `SEC-07`).
- **Development default:** The `dev` Wear OS flavor defaults to `http://10.0.2.2:8788` (the Android emulator loopback to the host machine) and permits cleartext only for local development (`MAN-04`).
- **Response security headers:** Every response — including errors — sets:
  - `Cache-Control: no-store`
  - `X-Content-Type-Options: nosniff`
  - `Strict-Transport-Security: max-age=31536000`
  - `Referrer-Policy: no-referrer`

## 2. Authentication and Headers

| Header | Scope | Purpose |
| --- | --- | --- |
| `X-Numa-Installation` | `POST /v1/session` and all authenticated routes | Opaque per-install random UUID generated locally on the watch (never hardware identifiers such as `ANDROID_ID`, `PRIV-04`) |
| `Authorization` | All `POST` routes except `/v1/session` | `Bearer <token>` returned by `POST /v1/session` |
| `Content-Type` | JSON and audio `POST` routes | `application/json` (or `audio/wav` for `/v1/transcriptions`) |

- **Session lifecycle:** `POST /v1/session` returns an HMAC-SHA256 signed token valid for one hour (`expiresAt`). Clients renew shortly before expiry and discard the token on `401 session_expired`; requests are never retried automatically in a blind loop.
- **Native-client policy:** Requests carrying an `Origin` header are rejected with `403 forbidden` (`NET-02`).
- **Single header choke point:** On Wear OS, `Authorization` and `X-Numa-Installation` are attached exclusively by `NumaHeaders` (`NET-03`).

## 3. Endpoints

Any route outside this table returns `404 not_found`.

| Method | Path | Auth | Summary |
| --- | --- | --- | --- |
| `GET` | `/health` | None | Liveness probe returning `{"service":"numa","status":"ok"}` |
| `GET` | `/privacy` | None | HTML privacy notice rendered from the active server's legal bundle (`503` if unconfigured) |
| `GET` | `/terms` | None | HTML terms of service rendered from the active server's legal bundle (`503` if unconfigured) |
| `POST` | `/v1/session` | Installation ID | Issues a one-hour signed session token |
| `POST` | `/v1/onboarding/turn` | Bearer | Processes one onboarding interview turn |
| `POST` | `/v1/persona/initialize` | Bearer | Generates initial `SOUL.md`, `USER.md`, and `MEMORY.md` documents from approved onboarding answers |
| `POST` | `/v1/reminders/interpret` | Bearer | Extracts structured reminder intent, date, and time from user text |
| `POST` | `/v1/transcriptions` | Bearer | Transcribes mono 16-bit PCM WAV (`16 kHz` or `48 kHz`, up to `20 s`) in memory (`es-MX`) |
| `POST` | `/v1/recommendations/widget` | Bearer | Generates or formats a concise widget/tile recommendation |
| `POST` | `/v2/conversation/turn` | Bearer | Single-turn conversational reply |
| `POST` | `/v2/agent/step` | Bearer | One step of the bounded conversation/memory agent loop (up to 3 inferences, 6 tool calls) |
| `POST` | `/v2/recommendations/step` | Bearer | One step of the bounded recommendation or Day Plan agent loop |
| `POST` | `/v2/recommendations/tool` | Bearer | Executes an authorized server-side external context tool (`weather_current`, `places_search`, `place_details`, `route_estimate`, `web_search`) |

Every Wear OS endpoint string is verified against [`contracts/api/openapi.json`](../../contracts/api/openapi.json) by rule `NET-04`.

## 4. Payload Constraints, Clock, and Fingerprints

- **Body limits:** The server reads streams with hard byte caps instead of trusting `Content-Length`: `12,000` bytes for standard v1 JSON bodies, bounded larger envelopes for v2 agent transcripts, and `1,920,044` bytes (`20 s` at `48 kHz`, 16-bit mono WAV + 44-byte header) for `/v1/transcriptions`. Oversized payloads receive `413 too_large`.
- **Clock skew:** Requests carrying a `clock` object must stay within five minutes of server time and supply a valid IANA time zone name.
- **Deterministic fingerprinting:** Onboarding answer fingerprints use canonical `JsJson.stringify` formatting (`NET-05`), pinned byte-for-byte by [`contracts/conformance/`](../../contracts/conformance/README.md).

## 5. Error Format and Status Codes

Every error response follows the uniform envelope:

```json
{
  "error": {
    "code": "session_expired",
    "message": "Vuelve a intentar para renovar la sesión."
  }
}
```

- `code` is a stable machine-readable ASCII identifier.
- `message` is a short user-facing string (currently Spanish es-MX).

| HTTP Status | Typical `code` | Meaning |
| --- | --- | --- |
| `400` | `empty`, `invalid_json`, `invalid_request`, `clock_skew` | Malformed or invalid payload, or a `clock` more than five minutes off the server time |
| `401` | `session_expired` | Missing, malformed, or expired bearer token |
| `403` | `forbidden` | Browser `Origin` header present or policy refusal |
| `404` | `not_found` | Unknown route |
| `413` | `too_large` | Body exceeded byte limit |
| `415` | `content_type` | Unexpected `Content-Type` header |
| `429` | `rate_limit`, `daily_quota`, `day_inference_limit`, `provider_limit` | Too many requests from one network or installation, daily quota used up, day-plan research budget spent, or the model provider is throttling. Includes `Retry-After: 60`, or `3600` when the self-hosted server refuses a call because the daily quota is used up |
| `502` | `invalid_response` | Upstream model or provider returned an unusable response |
| `503` | `not_configured` | Server missing signing secret, legal bundle, or model credentials |

## 6. Watch Client Requirements

- **Pre-consent isolation (`PRIV-01`):** No HTTP request (including `POST /v1/session`) is made before the user accepts the active server's legal notice.
- **Centralized HTTP client (`NET-07`):** Only `NumaHttpClient` constructs `OkHttpClient` instances, always configuring explicit `connectTimeout` and `readTimeout`.
- **No network in receivers or tiles (`NET-06`):** Broadcast receivers and Wear OS tiles read cached local state or schedule `WorkManager` jobs rather than issuing direct HTTP calls.
