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

## Pull requests

`main` is protected, so every change reaches it through a pull request.

1. Create a branch from an up-to-date `main` for one change: a feature, a fix, documentation or configuration.
2. Run the checks for what you touched (the pull request template lists them) and open a pull request to `main`.
3. The required checks must pass on the latest commit, with the branch up to date and every conversation resolved. Maintainers may then merge their own pull requests. [`CODEOWNERS`](.github/CODEOWNERS) asks the maintainers to review changes to the quality gate, licenses, legal machinery, brand or workflows.
4. Pull requests are merged by squash or rebase, so the history stays linear, and the branch is deleted after the merge.

## Documentation

The [documentation index](docs/README.md) explains where each document belongs and the conventions to follow. Update the documentation in the same pull request as the change it describes and run `node tools/check-docs.mjs`.

## Third-party code and content

- Before copying someone else's code, check that its license is compatible with the destination ([LICENSING.md](LICENSING.md#third-party-components) lists what each location accepts). Keep its notices and add it to `THIRD_PARTY_NOTICES.md`.
- Never commit secrets, keys, certificates, personal data or content you have no permission to share.

## Brand

Contributions grant or change no rights over Numa's name or identity ([trademark policy](brand/TRADEMARKS.md)).
