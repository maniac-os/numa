// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Capabilities injected by the hosting process into the request environment. A caller never selects
// them: the server builds the environment of each request (see src/node/server.mjs).

// Chat completion function (OpenAI-shaped payload in, OpenAI-shaped result out).
export function modelProvider(env) {
  return typeof env?.AI_COMPLETION === 'function' ? env.AI_COMPLETION : null;
}
// Speech-to-text function: (wavBytes, sampleRate) => Promise<string>.
export function speechProvider(env) {
  return typeof env?.AI_TRANSCRIBE === 'function' ? env.AI_TRANSCRIBE : null;
}
// Legal bundle served by this process: { manifest, privacy, terms }. Without one, automatic memory
// and recommendations stay closed and the legal pages are unavailable.
export function legalBundle(env) {
  return env?.LEGAL_BUNDLE || null;
}
// Earlier bundles of the same documents, used to keep editorial receipts valid.
export function legalArchive(env) {
  return Array.isArray(env?.LEGAL_ARCHIVE) ? env.LEGAL_ARCHIVE : [];
}
// External tools runtime (weather, places, routes, web) with its own quotas and receipts.
export function externalRuntime(env) {
  return env?.EXTERNAL_RUNTIME || null;
}
