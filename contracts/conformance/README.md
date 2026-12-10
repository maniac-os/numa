# Conformance vectors

These files pin the observable behavior of `packages/core`: the reference implementation of the rules
that every Numa client and server shares. Another implementation, such as the Wear OS app, runs the same
calls and must produce the same results.

## Format

Each file is `<Model>.<zone>.json` and follows the `numa-conformance/1` schema:

| Field | Meaning |
| --- | --- |
| `model` | Module name in `packages/core`, or `JsJson` for JavaScript serialization semantics |
| `source` | Path of the module, or `null` for `JsJson` |
| `timeZone` | IANA zone the cases ran in: `UTC`, `America/Mexico_City`, `America/New_York` or `Asia/Kolkata` |
| `now` | Frozen clock in milliseconds since the Unix epoch (2026-12-06T15:30:00Z) |
| `cases` | `id`, the exports it `covers`, and either `call` + `args` or a scripted run, with a `result` or the `error` message |

Values that JSON cannot hold are encoded as objects: `{"$undefined": true}`, `{"$number": "NaN"}`
(also `Infinity`, `-Infinity`, `-0`), `{"$bigint": "…"}`, `{"$function": "name"}`, `{"$date": "ISO"}`,
`{"$map": [[k, v]]}`, `{"$set": […]}` and `{"$bytes": "base64"}`.

The generator freezes the clock, seeds `Math.random` and numbers `crypto.randomUUID()` values, so every
run produces the same bytes. `env.json` records the Node, ICU and tz data versions of the last run.

## Regenerate

Change `packages/core` and its cases in `tools/conformance/cases`, then run with Node 24:

```sh
node tools/conformance/run.mjs          # rewrite the vectors
node tools/conformance/run.mjs --check  # fail if they are out of date
```

Review the diff of the vectors in the same commit as the change. Exports without vectors are listed in
`tools/conformance/uncovered.json`; `tests/conformance` fails when an export is neither covered nor
listed.

The vectors are licensed under Apache-2.0, like the API description.
