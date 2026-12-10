# Numa API

[`openapi.json`](openapi.json) describes, in OpenAPI 3.1, the HTTP API that every Numa server exposes
and every Numa client uses.

- It covers sessions, transcription, onboarding, persona initialization, reminders, suggestions, the
  conversation and memory agent, and the recommendation agent with its external tools.
- Validation rules shared by clients and servers live in `packages/core`. The document names the
  function that defines a field instead of repeating every nested rule.
- Byte-exact behavior (request JSON, WAV encoding, the profile fingerprint) is pinned by the vectors in
  [`../conformance`](../conformance).
- Change this document in the same commit as the server or client change it describes.
  `tests/contracts/openapi.test.mjs` checks its structure and the list of routes.

The document is licensed under Apache-2.0, so anyone can generate clients or servers from it.
