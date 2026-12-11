# Licensing

Numa is free and open source software. Each part of the repository uses the license that best fits its role. All code licenses are approved by the [Open Source Initiative](https://opensource.org/licenses); documentation uses Creative Commons, and the brand is not licensed.

## Map

| Part | Location | License | Why |
|---|---|---|---|
| Server, web app, shared core, prompts, tools and tests | everything not listed below | [AGPL-3.0-only](https://spdx.org/licenses/AGPL-3.0-only.html) | Anyone who offers a modified Numa as a network service must publish their source code |
| Wear OS app | `wearos/` | [MPL-2.0](https://spdx.org/licenses/MPL-2.0.html) | Changes to Numa's files stay open, while the app can ship through app stores and use platform SDKs |
| Watch-server contract, conformance vectors and SDKs | `contracts/`, `sdk/` | [Apache-2.0](https://spdx.org/licenses/Apache-2.0.html) | Anyone can build compatible clients, servers and integrations |
| Documentation | `docs/` and the project's Markdown files | [CC-BY-4.0](https://spdx.org/licenses/CC-BY-4.0.html) | Reusable with attribution |
| Names, logo, mascot and visual identity | `brand/` and the brand images inside `wearos/` | Not licensed | See the [trademark policy](brand/TRADEMARKS.md) |

[`LICENSE`](LICENSE) contains the AGPL-3.0, the default license. The full text of every license in use lives in the `LICENSES/` folder. The exact per-file map is [`REUSE.toml`](REUSE.toml), following the [REUSE](https://reuse.software) specification. An SPDX header inside a file takes precedence over the map.

## File headers

New source files start with an SPDX header that matches their location:

```text
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: AGPL-3.0-only
```

Use `MPL-2.0` in `wearos/`, `Apache-2.0` in `contracts/` and `sdk/`, and `CC-BY-4.0` in `docs/`. "The Numa Authors" are the people listed in [AUTHORS.md](AUTHORS.md) and everyone in the Git history.

## Obligations worth knowing

- **Network use (AGPL, section 13).** If you run a modified version of the server for other people to use over a network, you must offer them its source code. This applies to the official Numa service too: it only deploys published code and links to it.
- **Wear OS app (MPL-2.0).** Obligations apply per file: if you modify a Numa file and distribute the app, you publish that file. You may combine it with your own files under other licenses.
- **Contract and SDKs (Apache-2.0).** Keep the copyright and license notices. Includes a patent license.
- **Prompts** are part of the server and are covered by the AGPL-3.0.
- **No warranty.** Every license disclaims warranties to the extent permitted by law.

## Third-party components

Third-party code, data and tools keep their own licenses and copyright holders. They are listed in `THIRD_PARTY_NOTICES.md`.

Before adding third-party code, check that its license is compatible with the destination:

| Destination | Accepted licenses |
|---|---|
| AGPL-3.0 locations | MIT, BSD, Apache-2.0, MPL-2.0, GPL-3.0, AGPL-3.0 |
| `wearos/` | MIT, BSD, Apache-2.0, MPL-2.0 (never GPL or AGPL) |
| `contracts/`, `sdk/` | MIT, BSD, Apache-2.0 |

## Contributions

Contributions are accepted under the license of the location they land in, without a copyright assignment. Every commit carries a [Developer Certificate of Origin](DCO) sign-off. See [CONTRIBUTING.md](CONTRIBUTING.md).

## What these licenses do not cover

The licenses cover the **code**. Use of the **official service** run by the maniacOS team (the Numa cloud, the demo and the official app builds that connect to them) is governed by its own terms and privacy notice, published separately. Those documents never restrict the rights these licenses grant over the code. Whoever hosts their own instance is responsible for it and for the data it processes.
