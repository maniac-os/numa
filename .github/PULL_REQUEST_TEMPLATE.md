<!--
SPDX-FileCopyrightText: 2026 The Numa Authors
SPDX-License-Identifier: CC-BY-4.0
-->

## Summary

<!-- Describe what changed and why. -->

## Verification

<!-- List the commands run and distinguish unit/static tests, emulator checks, and physical watch checks. -->

- [ ] `npm test`
- [ ] `node tools/check-wearos.mjs --ratchet` (if Wear OS or rules changed)
- [ ] `cd wearos && ./gradlew test lint assemble -Pnuma.apiUrl=https://api.example.invalid` (if `wearos/` changed)
- [ ] `node tools/check-docs.mjs` (if docs changed)
- [ ] `reuse lint`

## Privacy and Legal Impact

- [ ] No change to collected data, purposes, recipients, permissions, retention, international transfers, or consent.
- [ ] Impact reviewed and documented below (if any provider, sensor, permission, or data flow changed).

## Checklist

- [ ] Every commit is signed off under the [Developer Certificate of Origin](../DCO) (`git commit -s`).
- [ ] New files include SPDX headers matching [`LICENSING.md`](../LICENSING.md) and [`REUSE.toml`](../REUSE.toml).
- [ ] No keys, tokens, `.env` files, or real personal data are included.
- [ ] Quality rules, lock files, ratchet files, and CI checks were not weakened.
