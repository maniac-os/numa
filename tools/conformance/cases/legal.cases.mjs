// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Legal manifests (the versions and hashes a client cites when the person accepts) and the local acceptance
// ledger (LegalConsent): acceptance, preferences, withdrawal, pulse authorization and receipt delivery.
import { loadModel } from '../lib.mjs';

const T = Date.UTC(2026, 11, 6, 15, 0, 0);
const empty = () => ({ installationId: '', writeKey: '', sequence: 0, current: null, pending: [], confirmedId: '', receivedAt: 0 });

export default [{
  model: 'LegalManifests', zones: ['UTC'],
  load: () => loadModel('LegalManifests'),
  cases: m => [
    { id: 'manifest', covers: ['LEGAL_MANIFEST'], run: () => m.LEGAL_MANIFEST },
    { id: 'known-manifests', covers: ['LEGAL_KNOWN_MANIFESTS'], run: () => m.LEGAL_KNOWN_MANIFESTS.map(x => ({ bundleId: x.bundleId, materialVersion: x.materialVersion, termsHash: x.termsHash, privacyHash: x.privacyHash, draft: x.draft })) }
  ]
}, {
  model: 'LegalConsent', zones: ['UTC'],
  load: () => loadModel('LegalConsent'),
  cases: m => {
    const accepted = m.recordLegalChoice(empty(), true, false, false, 'evt-1', 'inst-1', 'key-1', T);
    const withHealth = m.recordHealthConsent(accepted, true, 'evt-2', T + 1000);
    return [
      { id: 'empty.allows', run: () => ({ acceptance: m.hasLegalAcceptance(empty()), ai: m.legalAllowsAi(empty()), learning: m.legalAllowsLearning(empty()), memory: m.legalAllowsAutomaticMemory(empty()), health: m.legalAllowsHealth(empty()), policy: m.automaticMemoryPolicy() }),
        covers: ['LegalState', 'hasLegalAcceptance', 'legalAllowsAi', 'legalAllowsLearning', 'legalAllowsAutomaticMemory', 'legalAllowsHealth', 'automaticMemoryPolicy'] },
      { id: 'accept', fn: 'recordLegalChoice', args: [empty(), true, false, false, 'evt-1', 'inst-1', 'key-1', T] },
      { id: 'accept.requires-confirmation', fn: 'recordLegalChoice', args: [empty(), false, true, true, 'evt-1', 'inst-1', 'key-1', T] },
      { id: 'accept.bad-time', fn: 'recordLegalChoice', args: [empty(), true, true, true, 'evt-1', 'inst-1', 'key-1', 0] },
      { id: 'accept.missing-ids', fn: 'recordLegalChoice', args: [empty(), true, true, true, '', 'inst-1', 'key-1', T] },
      { id: 'accepted.allows', run: () => ({ acceptance: m.hasLegalAcceptance(accepted), ai: m.legalAllowsAi(accepted), learning: m.legalAllowsLearning(accepted), health: m.legalAllowsHealth(accepted) }) },
      { id: 'preferences', fn: 'recordLegalChoice', args: [accepted, true, true, false, 'evt-3', 'other', 'other', T + 5000] },
      { id: 'withdrawal', fn: 'recordLegalChoice', args: [withHealth, false, false, false, 'evt-4', 'inst-1', 'key-1', T + 9000, true] },
      { id: 'withdrawn.allows', run: () => { const w = m.recordLegalChoice(withHealth, false, false, false, 'evt-4', 'inst-1', 'key-1', T + 9000, true); return { acceptance: m.hasLegalAcceptance(w), ai: m.legalAllowsAi(w), health: m.legalAllowsHealth(w) }; } },
      { id: 'health.grant', fn: 'recordHealthConsent', args: [accepted, true, 'evt-2', T + 1000] },
      { id: 'health.same-state', fn: 'recordHealthConsent', args: [withHealth, true, 'evt-5', T + 2000] },
      { id: 'health.revoke', fn: 'recordHealthConsent', args: [withHealth, false, 'evt-6', T + 3000] },
      { id: 'health.without-acceptance', fn: 'recordHealthConsent', args: [empty(), true, 'evt-7', T] },
      { id: 'health.bad-id', fn: 'recordHealthConsent', args: [accepted, true, '', T] },
      { id: 'confirm.current', fn: 'confirmLegalEvent', args: [withHealth, 'evt-2', T + 4000] },
      { id: 'confirm.older', fn: 'confirmLegalEvent', args: [withHealth, 'evt-1', T + 4000] },
      { id: 'confirm.unknown', fn: 'confirmLegalEvent', args: [withHealth, 'nope', T + 4000] },
      { id: 'confirm.bad-time', fn: 'confirmLegalEvent', args: [withHealth, 'evt-2', -1] },
      { id: 'outbox.flush', covers: ['LegalOutbox'], run: async () => {
        let state = withHealth; const sent = [];
        const port = { read: () => state, commit: s => { state = s; },
          send: async (event, key) => { sent.push([event.id, key]); return { id: event.id, confirmed: event.id !== 'evt-2', receivedAt: T + 7000 }; } };
        await new m.LegalOutbox().flush(port);
        return { sent, state };
      } }
    ];
  }
}];
