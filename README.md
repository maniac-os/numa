# Numa

**An open source AI agent for your wrist that suggests and helps, without competing for your attention.**

> **Status: early development.** The repository is being set up; components are added progressively.

## Components

| Component | Location | Description |
|---|---|---|
| Wear OS app | `wearos/` | Kotlin and Wear Compose Material 3 |
| Server | `server/` | HTTP API, agents and providers; self-hostable with Node.js and SQLite |
| Shared core | `packages/core/` | Domain logic in TypeScript shared by the server and the web app |
| Web app | `web/` | Planned |
| Contracts | `contracts/` | Public watch-server API and conformance vectors |

## License

Server, web app and shared core: AGPL-3.0-only · Wear OS app: MPL-2.0 · Contracts and SDKs: Apache-2.0 · Documentation: CC-BY-4.0. See [LICENSING.md](LICENSING.md).

The Numa name, logo and mascot are not licensed; see [TRADEMARKS.md](TRADEMARKS.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Every commit needs a DCO sign-off. Please follow the [code of conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in [SECURITY.md](SECURITY.md).

Made by the maniacOS team.
