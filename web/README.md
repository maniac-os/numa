<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

# Numa Web Companion (Planned)

> **Status:** Planned — application code has not been implemented yet.

This directory is reserved for the Numa web companion application, which will provide a larger-screen interface for users who want to review, edit, and export their Numa profile, memory, reminders, and day plans alongside the Wear OS watch app.

## Planned Architecture

- **Shared domain logic:** Reuses [`packages/core`](../packages/core/README.md) directly in TypeScript so memory validation, capacity limits, profile normalization, legal consent checks, and day-plan rules match the server and watch byte-for-byte.
- **Public API integration:** Talks to a Numa server through the contract defined in [`contracts/api/openapi.json`](../contracts/api/openapi.json) (with browser authentication/session support added when the web client is built, keeping the watch API's native-client protections intact).
- **Cloud deployment:** Planned to integrate with AWS Amplify Gen 3 for web hosting and cloud backend services while continuing to support self-hosted deployments.
- **Frontend framework:** Deliberately deferred until implementation starts.

## Privacy and Ownership Commitments

The web companion follows the same non-negotiable guarantees as the watch app:

- No network requests or analytics before the user accepts the active server's privacy notice and terms.
- Full user visibility and control over `SOUL.md`, `USER.md`, and `MEMORY.md` (view, edit, delete, and export).
- Clear AI labeling and reporting actions on AI-generated suggestions and plans.

## License

Application code under `web/` will be licensed under **AGPL-3.0-only** (see [`LICENSING.md`](../LICENSING.md)).
