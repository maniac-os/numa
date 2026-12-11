# Numa

**An open source AI agent for your wrist that suggests and helps, without competing for your attention.**

> **Status: early development.** The server, the shared core and the Wear OS onboarding run today; most watch features are still being built (see [implementation status](docs/architecture.md#implementation-status)).

## Components

| Component | Location | Description |
|---|---|---|
| Wear OS app | [`wearos/`](wearos/README.md) | Kotlin and Wear Compose Material 3 |
| Server | [`server/`](server/README.md) | HTTP API, agents and providers; self-hostable with Node.js and SQLite |
| Shared core | [`packages/core/`](packages/core/README.md) | Domain logic in TypeScript shared by the server and the web app |
| Web app | [`web/`](web/README.md) | Planned |
| Contracts | `contracts/` | Public watch-server API and conformance vectors |

## Documentation

Start at the [documentation index](docs/README.md). The most used documents:

| Topic | Document |
|---|---|
| Set up, run the server and the watch app | [Development guide](docs/development/development.md) |
| Test suites, conformance vectors and quality checks | [Testing guide](docs/development/testing.md) |
| Repository and module structure | [Architecture](docs/architecture.md) |
| What Numa does | [Functional specification](docs/product/functional-spec.md) |
| Agents, memory and external tools | [Agent and memory architecture](docs/engineering/agent-and-memory.md) |
| Watch-server HTTP API | [API](docs/engineering/api.md) |
| Visual design and tokens | [Design system](docs/design/design-system.md) |
| Wear OS standards and permissions | [Quality standards](docs/wear-os-quality-standards.md) · [Permissions](docs/permissions.md) |

## License

Server, web app and shared core: AGPL-3.0-only · Wear OS app: MPL-2.0 · Contracts and SDKs: Apache-2.0 · Documentation: CC-BY-4.0. See [LICENSING.md](LICENSING.md).

The Numa name, logo and mascot are not licensed; see the [trademark policy](brand/TRADEMARKS.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Every commit needs a DCO sign-off. Please follow the [code of conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in [SECURITY.md](SECURITY.md).

Made by the maniacOS team.
