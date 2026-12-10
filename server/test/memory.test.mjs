// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryAuthorization, memoryEvidence, MEMORY_IDENTITY, MEMORY_SETTINGS_IDENTITY, checkMemoryReply, memoryClock } from '../src/memory/policy.mjs';
import { MEMORY_TOOLS, agentTranscript, agentStep } from '../src/memory/agent-tools.mjs';
import { memoryDocumentText, generatedPersonaFiles } from '../src/domain.mjs';
import { snapshot } from '../src/memory/conversation-policy.mjs';
import { chatCompletion } from '../src/providers/model.mjs';
import { converseInput } from '../src/providers/bedrock.mjs';
import { CURRENT, PREVIOUS, bundle, legalEnv, acceptance } from './helpers/legal.mjs';

const env = legalEnv();
const event = () => acceptance();
const mutation = { operation: 'write_document', document: 'SOUL.md', expectedRevision: 0, text: '# Trato\nHablar con calma.', evidenceIds: ['turn:source'], basis: 'explicit' };
test('memory snapshot carries canonical document authority without accepting arbitrary or duplicate paths', () => {
  const input = { revision: 2, files: { soulMd: '# S', userMd: '# U', memoryMd: '# M' }, records: [], managedDocuments: ['USER.md'] };
  assert.deepEqual(snapshot(input).managedDocuments, ['USER.md']);
  assert.throws(() => snapshot({ ...input, managedDocuments: ['../USER.md'] }));
  assert.throws(() => snapshot({ ...input, managedDocuments: ['USER.md', 'USER.md'] }));
});
test('document boundaries match watch Unicode counting and preserve an oversized stored USER without trimming', () => {
  for (const [document, limit] of [['SOUL.md', 20000], ['USER.md', 1375], ['MEMORY.md', 2200]]) {
    assert.equal(memoryDocumentText('😀'.repeat(limit), document), '😀'.repeat(limit));
    assert.throws(() => memoryDocumentText('😀'.repeat(limit + 1), document));
  }
  const old = ' ' + 'u'.repeat(1798) + '\n';
  assert.equal(memoryDocumentText(old, 'USER.md', true), old);
  assert.throws(() => generatedPersonaFiles({ soulMd: 'S', userMd: old, memoryMd: 'M' }));
});
function call(change = mutation) { return { id: 'write_1', type: 'function', function: { name: 'memory_update', arguments: JSON.stringify(change) } }; }
function transcript(change = mutation) { return [{ role: 'assistant', content: null, tool_calls: [call(change)] }, { role: 'tool', tool_call_id: 'write_1', content: '{"status":"committed","revision":1}' }]; }
test('automatic memory requires current material acceptance, including when the caller omits it', () => {
  assert.equal(memoryAuthorization({ memoryAuthorization: event() }, env), true);
  for (const altered of [undefined, { ...event(), materialVersion: 4 }, { ...event(), termsAccepted: false },
    { ...event(), learning: false }, { ...event(), privacyHash: 'unknown' }])
    assert.throws(() => memoryAuthorization({ memoryAuthorization: altered }, env));
  assert.throws(() => memoryAuthorization({ memoryAuthorization: event() }, { ...env, LEGAL_BUNDLE: undefined }), 'without a legal bundle automatic memory stays closed');
});
test('typed evidence rejects fixtures, stale/future/undated sensor data and duplicate identifiers', () => {
  const now = Date.now(), item = { id: 'sensor:one', kind: 'observation', origin: 'emulator', observedAt: now - 1, validUntil: now + 1000, text: '90 bpm; lectura aislada' };
  assert.equal(memoryEvidence([item], now)[0].origin, 'emulator');
  for (const edit of [{ origin: 'fixture' }, { observedAt: 0 }, { observedAt: now + 1 }, { validUntil: now }, { kind: 'invented' }])
    assert.throws(() => memoryEvidence([{ ...item, ...edit }], now));
  assert.throws(() => memoryEvidence([item, item], now));
});

test('historical memory has a distinct origin and tool basis, never impersonates a current reading', () => {
  const now = Date.now(), item = { id: 'memory:MEMORY.md:2', kind: 'memory', origin: 'memory',
    observedAt: now - 60000, validUntil: now + 1000, text: '{"historical":true,"sourceValidityEndedAt":1}' };
  assert.deepEqual(memoryEvidence([item], now), [item]);
  for (const change of [{ kind: 'observation' }, { origin: 'device' }, { origin: 'user' }])
    assert.throws(() => memoryEvidence([{ ...item, ...change }], now));
  assert.equal(agentTranscript(transcript({ ...mutation, basis: 'memory', evidenceIds: [item.id] }), 1, true).operations, 1);
  assert.match(MEMORY_IDENTITY, /Caducar una lectura no borra/);
});

test('selective forgetting validates complete documents, current request reference and typed profile fields', () => {
  const change = { operation: 'forget_documents', expectedRevision: 1, requestEvidenceId: 'turn:forget', profileFields: ['currentNeed'],
    changes: ['SOUL.md', 'USER.md', 'MEMORY.md'].map(document => ({ document, text: '# Conservado', evidenceIds: ['turn:forget'], basis: 'explicit' })) };
  const call = { id: 'forget_1', type: 'function', function: { name: 'memory_forget', arguments: JSON.stringify(change) } };
  const messages = [{ role: 'assistant', tool_calls: [call] }, { role: 'tool', tool_call_id: call.id,
    content: JSON.stringify({ status: 'committed', revision: 2, documents: ['SOUL.md', 'USER.md', 'MEMORY.md'] }) }];
  assert.equal(agentTranscript(messages, 1, true).operations, 1);
  assert.doesNotThrow(() => checkMemoryReply('Eliminé ese dato de mi memoria.', messages));
  call.function.arguments = JSON.stringify({ ...change, profileFields: ['unknown'] });
  assert.throws(() => agentTranscript(messages, 1, true));
});
test('shared tool contract accepts all three documents and rejects paths, extra arguments and quote fields', () => {
  const schema = MEMORY_TOOLS.find(tool => tool.function.name === 'memory_update').function.parameters;
  assert.deepEqual(schema.properties.document.enum, ['SOUL.md', 'USER.md', 'MEMORY.md']);
  for (const document of schema.properties.document.enum) assert.equal(agentTranscript(transcript({ ...mutation, document }), 1, true).operations, 1);
  for (const edit of [{ document: '../SOUL.md' }, { quote: 'copy' }, { expectedRevision: -1 }])
    assert.throws(() => agentTranscript(transcript({ ...mutation, ...edit }), 1, true));
  assert.ok(!MEMORY_TOOLS.some(tool => tool.function.name === 'personality_propose_update'));
});

test('atomic batch schema and transcript preserve one revision and reject duplicate/arbitrary documents', () => {
  const change = { operation: 'write_documents', expectedRevision: 0, changes: [
    { document: 'USER.md', text: '# Perfil', evidenceIds: ['turn:source'], basis: 'explicit' },
    { document: 'MEMORY.md', text: '# Continuidad', evidenceIds: ['turn:source'], basis: 'explicit' }
  ] };
  const batchCall = { id: 'batch_1', type: 'function', function: { name: 'memory_update_batch', arguments: JSON.stringify(change) } };
  const messages = [{ role: 'assistant', tool_calls: [batchCall] }, { role: 'tool', tool_call_id: 'batch_1', content: '{"status":"committed","revision":1,"documents":["USER.md","MEMORY.md"]}' }];
  assert.equal(agentTranscript(messages, 1, true).operations, 1);
  assert.doesNotThrow(() => checkMemoryReply('Actualicé USER.md y MEMORY.md.', messages));
  change.changes[1].document = 'USER.md'; batchCall.function.arguments = JSON.stringify(change);
  assert.throws(() => agentTranscript(messages, 1, true));
  assert.throws(() => agentTranscript(messages, 1, false));
});
test('automatic agent uses provider-neutral identity and validates generated mutations before returning them', async () => {
  let wire;
  const input = { automaticMemory: true, evidence: [], turns: [], memory: {} };
  const fake = { ...env, AI_COMPLETION: async payload => { wire = payload; return { choices: [{ message: { role: 'assistant', content: null, tool_calls: [call()] } }] }; } };
  const result = await agentStep(fake, input, agentTranscript([], 0, true), 0);
  assert.equal(result.message.tool_calls[0].function.name, 'memory_update');
  assert.ok(wire.messages[0].content.startsWith(MEMORY_IDENTITY)); assert.ok(wire.max_completion_tokens > 0);
  assert.match(MEMORY_IDENTITY, /corrección explícita reciente prevalece/); assert.doesNotMatch(MEMORY_IDENTITY, /Bedrock|OpenAI/);
  fake.AI_COMPLETION = async () => ({ choices: [{ message: { role: 'assistant', tool_calls: [call({ ...mutation, document: 'OTHER.md' })] } }] });
  await assert.rejects(() => agentStep(fake, input, agentTranscript([], 0, true), 0));
});

test('last memory inference cannot offer tools and retains completed receipts as data', async () => {
  const first = transcript();
  const secondCall = { ...call(), id: 'write_2' };
  const messages = [...first, { role: 'assistant', content: null, tool_calls: [secondCall] },
    { role: 'tool', tool_call_id: 'write_2', content: '{"status":"committed","revision":2}' }];
  let wire;
  const fake = { ...env, AI_COMPLETION: async payload => { wire = payload; return { choices: [{ message: { role: 'assistant', content: 'El reloj confirma la actualización de la memoria.' } }] }; } };
  await agentStep(fake, { automaticMemory: true }, agentTranscript(messages, 2, true), 2);
  assert.equal(wire.tools, undefined); assert.equal(wire.messages.length, 2);
  assert.equal(JSON.parse(wire.messages[1].content).completedToolTranscript.at(-1).content, '{"status":"committed","revision":2}');
});

test('a real memory receipt permits confirmation while denied/unrelated receipts never authorize memory or native success', () => {
  const messages = transcript(); messages[1].content = '{"status":"committed","document":"SOUL.md","revision":1}';
  assert.doesNotThrow(() => checkMemoryReply('Guardé el trato sereno en SOUL.md.', messages));
  for (const value of ['Programé un aviso.', 'Cancelé el recordatorio.', 'Guardé un recordatorio.', 'He creado una alarma.'])
    assert.throws(() => checkMemoryReply(value, messages));
  for (const content of ['{"status":"denied"}', '{"status":"failed"}', '{"status":"conflict"}', '{"status":"committed","revision":1}'])
    assert.throws(() => checkMemoryReply('Actualicé SOUL.md.', [messages[0], { ...messages[1], content }]));
  assert.throws(() => checkMemoryReply('Guardé SOUL.md.', []));
});

test('relative dates use the supplied local clock across timezone and year boundaries', () => {
  const value = memoryClock('America/Mexico_City', Date.parse('2027-01-01T03:00:00Z'));
  assert.equal(value.localDate, '2026-12-31'); assert.equal(value.tomorrowDate, '2027-01-01');
  assert.throws(() => memoryClock('invented/zone'));
});

const current = CURRENT, older = PREVIOUS;
const authorizationEnv = manifest => ({ LEGAL_BUNDLE: bundle(manifest), LEGAL_ARCHIVE: [bundle(PREVIOUS)] });
const accepted = manifest => acceptance(manifest);
test('known editorial receipts of the same material remain authorized after a descriptive update', () => {
  assert.equal(memoryAuthorization({ memoryAuthorization: accepted(older) }, authorizationEnv(current)), true);
  assert.equal(memoryAuthorization({ memoryAuthorization: accepted(current) }, authorizationEnv(current)), true);
});
test('mixed or forged hashes, withdrawal and missing consent never gain editorial compatibility', () => {
  for (const bad of [{ ...accepted(older), privacyHash: '0'.repeat(64) }, { ...accepted(older), privacyVersion: current.privacyVersion },
    { ...accepted(older), kind: 'withdrawal' }, { ...accepted(older), termsAccepted: false }, { ...accepted(older), ai: false }, { ...accepted(older), learning: false }]) {
    assert.throws(() => memoryAuthorization({ memoryAuthorization: bad }, authorizationEnv(current)), /acepta/);
  }
  assert.throws(() => memoryAuthorization({}, authorizationEnv(current)), /acepta/);
});
test('a material, external-policy or draft/final boundary still requires current consent', () => {
  for (const manifest of [{ ...current, materialVersion: current.materialVersion + 1 },
    { ...current, bundleId: 'f'.repeat(64), externalPolicy: 'recommendations/2' }, { ...current, bundleId: 'f'.repeat(64), draft: !current.draft }]) {
    assert.throws(() => memoryAuthorization({ memoryAuthorization: accepted(older) }, authorizationEnv(manifest)), /acepta/);
  }
});

const empty = agentTranscript([], 0, true);
const settingsInput = { automaticMemory: true, mode: 'memory_settings' };
const provider = reply => ({ AI_COMPLETION: async payload => reply(payload) });
const reply = content => ({ choices: [{ message: { role: 'assistant', content } }] });
test('settings scope is isolated; regular conversation and maintenance keep their budgets and identities', async () => {
  for (const mode of ['memory_settings', 'user', 'maintenance']) {
    await agentStep(provider(payload => {
      assert.equal(payload.messages[0].content.includes(MEMORY_SETTINGS_IDENTITY), mode === 'memory_settings');
      assert.equal(payload.max_completion_tokens, mode === 'user' ? 1500 : 4096, 'settings and the single maintenance inference write whole documents');
      const names = payload.tools.map(tool => tool.function.name);
      assert.equal(names.includes('reminders_propose_create'), mode === 'user');
      assert.equal(names.includes('memory_forget'), mode !== 'maintenance');
      return reply('Puedes revisar lo que recuerdo.');
    }), { ...settingsInput, mode }, empty, 0);
  }
});

test('settings bounds visible text and rejects unauthorized tools even when the model emits them', async () => {
  // Oversized visible text is cut to the limit (at a sentence when possible) instead of losing the step.
  const cut = await agentStep(provider(() => reply('Revisé tu memoria. ' + 'Detalle adicional sin fin '.repeat(20))), settingsInput, empty, 0);
  assert(Array.from(cut.message.content).length <= 240); assert(cut.message.content.startsWith('Revisé tu memoria.') && cut.message.content.endsWith('…'), 'cut at a word with an ellipsis when no sentence ends late enough');
  assert(Array.from((await agentStep(provider(() => reply('x'.repeat(241))), settingsInput, empty, 0)).message.content).length <= 240);
  const call = { id: 'native', type: 'function', function: { name: 'reminders_list', arguments: '{}' } };
  await assert.rejects(agentStep(provider(() => ({ choices: [{ message: { role: 'assistant', tool_calls: [call] } }] })), settingsInput, empty, 0), /alcance/);
  const prior = agentTranscript([{ role: 'assistant', tool_calls: [call] }, { role: 'tool', tool_call_id: 'native', content: '{}' }], 1, true);
  await assert.rejects(agentStep(provider(() => { throw Error('must not invoke'); }), settingsInput, prior, 1), /alcance/);
});

test('settings closing uses 512 tokens including model reasoning; work retains document capacity', async () => {
  const messages = [];
  for (const id of ['read1', 'read2']) messages.push({ role: 'assistant', tool_calls: [{ id, type: 'function', function: { name: 'memory_read', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: id, content: '{}' });
  await agentStep(provider(payload => {
    assert.equal(payload.tools, undefined);
    assert.equal(payload._numaHonorTokenLimit, true);
    assert.equal(converseInput(payload).inferenceConfig.maxTokens, 512);
    return reply('Aquí puedes revisar lo que recuerdo.');
  }), settingsInput, agentTranscript(messages, 2, true), 2);
  const body = JSON.stringify({ messages: [{ role: 'user', content: 'test' }], max_completion_tokens: 512 });
  await chatCompletion(provider(payload => {
    assert.equal(payload._numaHonorTokenLimit, undefined);
    assert.equal(converseInput(payload).inferenceConfig.maxTokens, 4096);
    return reply('ok');
  }), { body });
});
