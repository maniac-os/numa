# Numa core

Domain logic shared by the Numa server and its clients: context capture, memory, onboarding,
recommendations, day plans, reminders and routines.

- Plain TypeScript with no dependencies, no network and no storage. Callers pass in time, state and
  readings, so every function can run on a server, in a browser or in tests.
- Node 24 runs the sources directly through type stripping; there is no build step. Use only erasable
  TypeScript syntax (no `enum`, `namespace` or parameter properties).
- One folder per domain under `src/`. Relative imports always include the `.ts` extension.
- Other workspaces import modules by path, for example
  `import { validReading } from '@maniac-os/numa-core/context/SourceContext.ts'`.
- These modules are the reference implementation of Numa's domain rules. Other implementations, such as
  the Wear OS app, are checked against conformance vectors generated from them.
- User-facing strings (validation messages, document text) are product content and stay in Spanish
  (es-MX) for now. Code, comments and test names are in English.

## Tests

```sh
npm test -w packages/core
```
