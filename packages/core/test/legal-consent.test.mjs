// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { LegalState, LegalOutbox, hasLegalAcceptance, legalAllowsAi, legalAllowsLearning, recordLegalChoice, confirmLegalEvent, legalAllowsHealth, recordHealthConsent } from '../src/legal/LegalConsent.ts';
import { LEGAL_MANIFEST, LEGAL_KNOWN_MANIFESTS } from '../src/legal/LegalManifests.ts';
// When the documents make AI and automatic memory part of the service, both choices are always recorded as
// granted; an optional refusal only exists in a material without that policy.
const AUTOMATIC = LEGAL_MANIFEST.memoryPolicy === 'automatic';
const now = Date.now(), install = 'installation-test-123456', key = 'a'.repeat(64);
function accept(state = new LegalState(), ai = false, learning = false, id = 'acceptance-event-123456') {
  return recordLegalChoice(state, true, ai, learning, id, install, key, now);
}
test('no acceptance is inferred from stray booleans or merely reading documents', () => {
  const state = new LegalState(); state.aiConsent = true; state.learning = true;
  assert.equal(hasLegalAcceptance(state), false); assert.equal(legalAllowsAi(state), false); assert.equal(legalAllowsLearning(state), false);
  assert.equal(state.pending.length, 0);
});
test('the required declaration gates progression without mutating selections on failure', () => {
  const state = new LegalState();
  assert.throws(() => recordLegalChoice(state, false, true, true, 'id', install, key, now));
  assert.equal(state.current, null); assert.equal(state.sequence, 0);
});
test('all four AI and learning combinations persist independently and locally', () => {
  for (const ai of [false, true]) for (const learning of [false, true]) {
    const state = accept(new LegalState(), ai, learning);
    assert.equal(hasLegalAcceptance(state), true); assert.equal(legalAllowsAi(state), AUTOMATIC || ai); assert.equal(legalAllowsLearning(state), AUTOMATIC || learning);
    assert.equal(state.current.ai, AUTOMATIC || ai); assert.equal(state.current.learning, AUTOMATIC || learning);
    assert.equal(state.pending.length, 1); assert.equal(state.receivedAt, 0);
    assert.equal(state.current.termsHash, LEGAL_MANIFEST.termsHash); assert.equal(state.current.privacyHash, LEGAL_MANIFEST.privacyHash);
  }
});
test('unknown hashes and a material-version change cannot authorize treatment', () => {
  const state = accept(new LegalState(), true, true);
  state.current.privacyHash = 'b'.repeat(64); assert.equal(hasLegalAcceptance(state), false);
  state.current.privacyHash = LEGAL_MANIFEST.privacyHash; state.current.materialVersion++;
  assert.equal(legalAllowsAi(state), false); assert.equal(legalAllowsLearning(state), false);
});
test('a known editorial revision keeps the first acceptance without a new onboarding gate', () => {
  const state = accept();
  const previous = LEGAL_KNOWN_MANIFESTS.find(manifest => manifest.bundleId !== LEGAL_MANIFEST.bundleId && manifest.materialVersion === LEGAL_MANIFEST.materialVersion);
  // A material with a single revision has no earlier one yet; the rule is exercised as soon as one exists.
  if (!previous) { assert.equal(LEGAL_KNOWN_MANIFESTS.filter(manifest => manifest.materialVersion === LEGAL_MANIFEST.materialVersion).length, 1); return; }
  for (const key of ['bundleId', 'materialVersion', 'termsVersion', 'termsHash', 'privacyVersion', 'privacyHash']) state.current[key] = previous[key];
  assert.equal(hasLegalAcceptance(state), true); assert.equal(state.pending.length, 1);
});
test('restart preserves the exact pending receipt, installation and selected choices', () => {
  const state = accept(new LegalState(), true, false), restarted = JSON.parse(JSON.stringify(state));
  assert.equal(hasLegalAcceptance(restarted), true); assert.deepEqual(restarted.pending, state.pending);
  assert.equal(restarted.writeKey, key); assert.equal(restarted.installationId, install);
});
test('changing choices preserves previous unsent events and uses a monotonic sequence', () => {
  const first = accept(new LegalState(), true, true);
  const changed = accept(first, false, true, 'preferences-event-123456');
  assert.equal(changed.current.kind, 'preferences'); assert.equal(changed.current.sequence, 2); assert.equal(changed.pending.length, 2);
  assert.equal(first.current.ai, true); assert.equal(legalAllowsAi(changed), AUTOMATIC);
  assert.equal(changed.installationId, install); assert.equal(changed.writeKey, key);
});
test('acknowledging an old event never confirms or overwrites the latest choice', () => {
  const first = accept(new LegalState(), true, true), latest = accept(first, false, false, 'preferences-event-123456');
  const ack = confirmLegalEvent(latest, first.current.id, now + 1000);
  assert.equal(ack.pending.length, 1); assert.equal(ack.confirmedId, ''); assert.equal(legalAllowsAi(ack), AUTOMATIC);
  assert.equal(confirmLegalEvent(ack, latest.current.id, now + 1000).confirmedId, latest.current.id);
});
test('foreign or malformed acknowledgements leave the durable queue untouched', () => {
  const state = accept();
  assert.equal(confirmLegalEvent(state, 'unknown', now), state);
  assert.equal(confirmLegalEvent(state, state.current.id, -1), state);
});
test('withdrawal disables both optional treatments and remains pending offline', () => {
  const state = accept(new LegalState(), true, true);
  const withdrawn = recordLegalChoice(state, false, true, true, 'withdrawal-event-123456', install, key, now + 1, true);
  assert.equal(hasLegalAcceptance(withdrawn), false); assert.equal(legalAllowsAi(withdrawn), false); assert.equal(legalAllowsLearning(withdrawn), false);
  assert.equal(withdrawn.pending.length, 2); assert.equal(withdrawn.current.kind, 'withdrawal');
});
test('offline delivery and a failed durable acknowledgement retry the same event', async () => {
  let state = accept(); let calls = 0;
  const outbox = new LegalOutbox();
  const port = { read: () => state, async send(event) { calls++; throw new Error('offline'); }, commit(next) { state = next; } };
  await outbox.flush(port); assert.equal(state.pending.length, 1); assert.equal(calls, 1);
  const id = state.current.id;
  port.send = async event => { assert.equal(event.id, id); calls++; return { id, confirmed: true, receivedAt: now }; };
  port.commit = () => { throw new Error('disk full'); };
  await outbox.flush(port); assert.equal(state.pending.length, 1);
  port.commit = next => { state = next; };
  await outbox.flush(port); assert.equal(state.pending.length, 0); assert.equal(state.confirmedId, id);
});
test('a pending network acknowledgement cannot overwrite a new local choice or run concurrent drains', async () => {
  let state = accept(new LegalState(), true, true), unblock;
  const outbox = new LegalOutbox(); let calls = 0;
  const port = { read: () => state, async send(event) {
    calls++;
    if (calls === 1) await new Promise(resolve => { unblock = resolve; });
    return { id: event.id, confirmed: true, receivedAt: now };
  }, commit(next) { state = next; } };
  const pending = outbox.flush(port);
  await outbox.flush(port); assert.equal(calls, 1);
  state = accept(state, false, false, 'changed-during-request-123456');
  unblock(); await pending;
  assert.equal(state.current.ai, AUTOMATIC); assert.equal(state.current.learning, AUTOMATIC);
  assert.equal(state.confirmedId, 'changed-during-request-123456'); assert.equal(state.pending.length, 0);
});
test('invalid acknowledgements retain events and drain work is bounded', async () => {
  let state = accept(); const outbox = new LegalOutbox();
  const port = { read: () => state, async send() { return { id: 'foreign', confirmed: true, receivedAt: now }; }, commit(next) { state = next; } };
  await outbox.flush(port); assert.equal(state.pending.length, 1);
  for (let at = 0; at < 12; at++) state = accept(state, false, false, `additional-event-${at}-123456`);
  let calls = 0;
  port.send = async event => { calls++; return { id: event.id, confirmed: true, receivedAt: now }; };
  await outbox.flush(port); assert.equal(calls, 8); assert.equal(state.pending.length, 5);
});

test('pulse authorization is a ledger entry with date and documents, and ends with the grant', () => {
  const empty = new LegalState(); assert.equal(recordHealthConsent(empty, true, 'health-event-1234567', now), empty);
  const accepted = accept(new LegalState(), true, true);
  assert.equal(legalAllowsHealth(accepted), false); assert.equal(accepted.current.health, false);
  const granted = recordHealthConsent(accepted, true, 'health-grant-1234567', now + 10);
  assert.equal(legalAllowsHealth(granted), true); assert.equal(granted.current.kind, 'preferences');
  assert.equal(granted.current.acceptedAt, now + 10); assert.equal(granted.current.sequence, 2); assert.equal(granted.pending.length, 2);
  for (const key of ['bundleId', 'materialVersion', 'privacyVersion', 'privacyHash', 'termsVersion', 'termsHash']) assert.equal(granted.current[key], LEGAL_MANIFEST[key]);
  assert.equal(granted.current.ai, true); assert.equal(granted.current.learning, true); assert.equal(hasLegalAcceptance(granted), true);
  assert.equal(recordHealthConsent(granted, true, 'health-again-1234567', now + 20), granted, 'an unchanged grant writes nothing');
  const ended = recordHealthConsent(granted, false, 'health-ended-1234567', now + 30);
  assert.equal(legalAllowsHealth(ended), false); assert.equal(ended.current.health, false); assert.equal(ended.pending.length, 3);
  const prefs = recordLegalChoice(granted, true, true, false, 'preferences-event-123456', install, key, now + 40);
  assert.equal(prefs.current.health, true, 'changing other choices keeps the pulse authorization');
  const withdrawn = recordLegalChoice(granted, false, false, false, 'withdrawal-event-123456', install, key, now + 50, true);
  assert.equal(withdrawn.current.health, false); assert.equal(legalAllowsHealth(withdrawn), false);
  assert.equal(recordHealthConsent(withdrawn, true, 'health-after-1234567', now + 60), withdrawn, 'no record without a valid acceptance');
  const withoutHealth = accept(); delete withoutHealth.current.health; assert.equal(legalAllowsHealth(withoutHealth), false);
});
