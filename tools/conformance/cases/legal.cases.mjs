// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Legal manifests: the versions and hashes a client cites when the person accepts, and the bundleId every
// implementation recomputes from them.
import { loadModel } from '../lib.mjs';

export default [{
  model: 'LegalManifests', zones: ['UTC'],
  load: () => loadModel('LegalManifests'),
  cases: m => [
    { id: 'manifest', covers: ['LEGAL_MANIFEST'], run: () => m.LEGAL_MANIFEST },
    { id: 'known-manifests', covers: ['LEGAL_KNOWN_MANIFESTS'], run: () => m.LEGAL_KNOWN_MANIFESTS.map(x => ({ bundleId: x.bundleId, materialVersion: x.materialVersion, termsHash: x.termsHash, privacyHash: x.privacyHash, draft: x.draft })) }
  ]
}];
