# Contributing to Numa

> The project is being set up and does not accept external contributions yet. This guide already sets the licensing and origin rules.

## License of your contribution

Your contribution is accepted under the license of the location it lands in ([LICENSING.md](LICENSING.md)), and you keep your copyright. **There is no CLA**: no copyright assignment is requested.

## Developer Certificate of Origin (DCO)

Every commit must carry a `Signed-off-by` line with your name and email. With it you certify what the [DCO](DCO) says: that you have the right to submit the code under the project's license.

```bash
git commit -s -m "feat(server): describe the change"
```

- Sign off with a known identity: your name or an established handle, never an anonymous one. The email may be a no-reply address of your Git host.
- Sign off only your own work. Never sign off on behalf of someone else.
- If you use AI tools to write code, the sign-off is still yours: you reviewed the change, you answer for it, and you confirm it does not include code under an incompatible license.
- Commits without a sign-off are not merged.

## Commits

- One goal per commit: features, fixes, configuration and documentation go in separate commits, each one building and passing its tests.
- [Conventional Commits](https://www.conventionalcommits.org) in English with lowercase types: `feat(wearos): add reminder list`.

## Third-party code and content

- Before copying someone else's code, check that its license is compatible with the destination ([LICENSING.md](LICENSING.md#third-party-components) lists what each location accepts). Keep its notices and add it to `THIRD_PARTY_NOTICES.md`.
- Never commit secrets, keys, certificates, personal data or content you have no permission to share.

## Brand

Contributions grant or change no rights over Numa's name or identity ([trademark policy](brand/TRADEMARKS.md)).
