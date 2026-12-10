// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// The development bundle the server serves and the manifests packages/core cites come from the same source:
// an acceptance recorded by a client satisfies the server's memory consent check.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LegalState, recordLegalChoice } from '../../packages/core/src/legal/LegalConsent.ts';
import { LEGAL_MANIFEST, LEGAL_KNOWN_MANIFESTS } from '../../packages/core/src/legal/LegalManifests.ts';
import { memoryAuthorization } from '../../server/src/memory/policy.mjs';
import { legalDocumentResponse } from '../../server/src/legal.mjs';

const bundle = JSON.parse(fs.readFileSync(new URL('../../legal/placeholder/bundle.json', import.meta.url), 'utf8'));
const env = { LEGAL_BUNDLE: { manifest: bundle.manifest, privacy: bundle.privacy, terms: bundle.terms }, LEGAL_ARCHIVE: bundle.archive };
const accept = () => recordLegalChoice(new LegalState(), true, true, true, 'acceptance-event-123456', 'installation-test-123456', 'a'.repeat(64), Date.now());

test('the server bundle and the core manifests describe the same documents', () => {
  assert.deepEqual(bundle.manifest, LEGAL_MANIFEST);
  assert.deepEqual(bundle.archive.map(item => item.manifest), LEGAL_KNOWN_MANIFESTS);
});

test('a client acceptance of the placeholder authorizes memory on the server; changes and withdrawal do not', () => {
  const state = accept();
  assert.equal(memoryAuthorization({ memoryAuthorization: state.current }, env), true);
  const altered = { ...state.current, privacyHash: 'b'.repeat(64) };
  assert.throws(() => memoryAuthorization({ memoryAuthorization: altered }, env), error => error.code === 'memory_authorization_required');
  const withdrawn = recordLegalChoice(state, false, false, false, 'withdrawal-event-123456', 'installation-test-123456', 'a'.repeat(64), Date.now(), true);
  assert.throws(() => memoryAuthorization({ memoryAuthorization: withdrawn.current }, env), error => error.code === 'memory_authorization_required');
});

test('the placeholder pages are served as a labelled draft without operator data', async () => {
  for (const kind of ['privacy', 'terms']) {
    const result = legalDocumentResponse(kind, env.LEGAL_BUNDLE), page = await result.text();
    assert.equal(result.status, 200);
    assert.match(page, /Borrador de desarrollo/);
    assert.ok(page.includes(bundle[kind].title));
    assert.doesNotMatch(page, /@|PENDIENTE:/, 'no contact address and no pending operator fields');
  }
});
