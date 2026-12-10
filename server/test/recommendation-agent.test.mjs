// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { executionClock, prepareRecommendationStep, recommendationStep, recommendationTranscript, INITIAL_EVIDENCE_CHARS, finalDecision, unreachablePlaces, placeReceipts, candidatePlace, sentenceCut } from '../src/recommendation/agent.mjs';
import { converseInput } from '../src/providers/bedrock.mjs';
const input = () => { const now = Date.now(); return { version: 'recommendation-evaluation/1', id: 'rec-test', startedAt: now - 1000, expiresAt: now + 590000,
  acceptanceId: 'acceptance-1', stateKey: 'context-1', memoryRevision: 2, timeZone: 'America/Mexico_City', files: {
    soulMd: '# Numa\nTrato sereno.', userMd: '# Persona\nLe gusta dibujar.', memoryMd: '# Continuidad\nTiene pendiente un boceto.' }, evidence: [], sources: [] }; };
const final = evaluation => ({ version: 'recommendation-decision/1', evaluationId: evaluation.id, memoryRevision: 2, stateKey: 'context-1', status: 'recommend', reason: 'Un paso útil.',
  candidates: [{ id: 'sketch', title: '¿Un boceto?', action: 'Elige un objeto y dibuja su contorno.', reason: 'Te gusta dibujar.', evidenceIds: ['document:USER.md'], validUntil: Date.now() + 20000, channel: 'app' }] });
const call = (id, name, args = {}) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const pair = (c, receipt = { status: 'read' }) => [{ role: 'assistant', content: null, tool_calls: [c] }, { role: 'tool', tool_call_id: c.id, content: JSON.stringify(receipt) }];
const memoryContext = prepared => JSON.parse(prepared.payload.messages[0].content.split('\nNUMA_MEMORY_CONTEXT_JSON\n')[1]);

test('web attempts disable memory writes, including mixed batches and unavailable web results', async () => {
  const evaluation = input();
  evaluation.evidence = [{ id: 'goal', kind: 'commitment', origin: 'user', observedAt: evaluation.startedAt, validUntil: evaluation.expiresAt, text: 'Un pendiente.' }];
  const web = call('web', 'web_search', { query: 'Museo de Pruebas horarios' });
  const write = call('write', 'memory_update', { operation: 'write_document', expectedRevision: 2, document: 'MEMORY.md', text: '# Continuidad\nUn pendiente.', evidenceIds: ['goal'], basis: 'explicit' });
  const messages = pair(web, { version: 'external-result/1', callId: web.id, status: 'unavailable', references: [], content: '{}' });
  const next = prepareRecommendationStep({ evaluation, messages, step: 1 });
  assert(!next.payload.tools.some(tool => tool.function.name.startsWith('memory_update')));
  assert.throws(() => recommendationTranscript(evaluation, [...messages, ...pair(write)], 2), /búsqueda web/);
  const first = prepareRecommendationStep({ evaluation, messages: [], step: 0 }, Date.now(), ['web_search']);
  for (const calls of [[web, write], [write, web]]) {
    await assert.rejects(recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', tool_calls: calls } }] }) }, first), /búsqueda web/);
  }
});
test('selected evidence arrives complete beyond six items, prioritized and within a defensive text budget', () => {
  const evaluation = input(), at = evaluation.startedAt;
  evaluation.evidence = Array.from({ length: 10 }, (_, i) => ({ id: 'indicator:' + i, kind: 'indicator', origin: 'emulator', observedAt: at - i, validUntil: evaluation.expiresAt, text: 'Indicador ' + i }))
    .concat([{ id: 'goal', kind: 'commitment', origin: 'user', observedAt: at - 50, validUntil: evaluation.expiresAt, text: 'Un pendiente.' }]);
  const initial = prepared => JSON.parse(prepared.payload.messages.find(message => message.role === 'user' && message.content.includes('"initialEvidence"')).content).initialEvidence;
  const all = initial(prepareRecommendationStep({ evaluation, messages: [], step: 0 }));
  assert.equal(all.length, 11); assert.equal(all[0].id, 'goal'); assert.equal(all[1].id, 'indicator:0');
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  assert(!prepared.payload.tools.some(tool => tool.function.name === 'context_read'), 'nothing left to read when everything is already complete');
  for (let i = 0; i < 20; i++) evaluation.evidence.push({ id: 'large-' + i, kind: 'observation', origin: 'emulator', observedAt: at - 200 - i, validUntil: evaluation.expiresAt, text: 'x'.repeat(1200) });
  const bounded = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  assert(initial(bounded).reduce((sum, item) => sum + item.text.length, 0) <= INITIAL_EVIDENCE_CHARS);
  assert(initial(bounded).some(item => item.id === 'large-0') && !initial(bounded).some(item => item.id === 'large-19'), 'the remainder stays in the catalog');
  assert(bounded.payload.tools.some(tool => tool.function.name === 'context_read'));
});
test('final decision accepts one trailing decision object after visible prose, never trailing text or ambiguity', async () => {
  const evaluation = input(), value = final(evaluation), json = JSON.stringify(value);
  assert.deepEqual(finalDecision(json), value);
  assert.deepEqual(finalDecision('```json\n' + json + '\n```'), value);
  assert.deepEqual(finalDecision('Analizo el contexto: hora, zona y gustos.\n\n' + json), value);
  assert.deepEqual(finalDecision('Resumen previo.\n```json\n' + json + '\n```'), value);
  assert.equal(finalDecision(json + '\nListo.'), null, 'trailing text still fails');
  assert.equal(finalDecision('Ejemplo {"a":1} y luego ' + json), null, 'braces in the prose make it ambiguous');
  assert.equal(finalDecision('Texto ' + JSON.stringify({ status: 'recommend' })), null, 'leading prose only accepted before a decision object');
  assert.equal(finalDecision(json + json), null);
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const result = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: 'Primero reviso lo que sé.\n' + json } }] }) }, prepared);
  assert.equal(result.decision.candidates[0].id, 'sketch');
  assert(!JSON.stringify(result).includes('Primero reviso'), 'discarded prose is not returned');
});test('bare document names in a decision are normalized to the three current document references', async () => {
  const evaluation = input(), prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const value = final(evaluation); value.candidates[0].evidenceIds = ['USER.md', 'document:USER.md', 'MEMORY.md'];
  const result = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared);
  assert.deepEqual(result.decision.candidates[0].evidenceIds, ['document:USER.md', 'document:MEMORY.md']);
  value.candidates[0].evidenceIds = ['NOTES.md'];
  // An idea citing an unknown document is dropped; with none left the decision keeps the local idea.
  const dropped = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared);
  assert.deepEqual([dropped.decision.status, dropped.decision.candidates.length], ['no_opportunity', 0]);
});
test('every inference receives a fresh temporal block, stable prefix and complete documents without a clock tool', () => {
  const evaluation = input(), first = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const second = prepareRecommendationStep({ evaluation, messages: pair(call('read', 'reminders_list')), step: 1 }, Date.now() + 2000);
  const a = JSON.parse(first.payload.messages[1].content), b = JSON.parse(second.payload.messages[1].content);
  assert(b.executionClock.now > a.executionClock.now); assert.equal(first.payload.messages[0].content, second.payload.messages[0].content);
  assert.deepEqual(memoryContext(first).files, evaluation.files); assert.equal(a.files, undefined); assert.equal(a.evaluation.id, evaluation.id);
  assert.deepEqual(a.validityOptions, [evaluation.startedAt + 10800000], 'proposal validity is capped at three hours, not by the evaluation lifetime');
  assert.equal(first.payload.response_format, undefined);
  assert.equal(executionClock('America/Mexico_City', Date.UTC(2026, 10, 3, 5)).localDate, '2026-11-02');
  assert.equal(executionClock('America/Mexico_City', Date.UTC(2026, 10, 3, 5)).weekday, 'Monday');
  const native = converseInput(first.payload); assert.equal(native.inferenceConfig.maxTokens, 4096);
  assert.equal(native.outputConfig, undefined); assert(native.toolConfig);
  assert(!native.additionalModelRequestFields); assert(!first.payload.tools.some(t => /weather|places|web|forget|propose|memory_read/.test(t.function.name)));
});
test('input budget preserves full maximum Unicode documents and refuses excessive transcripts without trimming', () => {
  const evaluation = input(); evaluation.files = { soulMd: '😀'.repeat(20000), userMd: '😀'.repeat(1375), memoryMd: '😀'.repeat(2200) };
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  assert.deepEqual(memoryContext(prepared).files, evaluation.files);
  assert(Buffer.byteLength(JSON.stringify(prepared.payload)) <= 140000);
  assert.throws(() => prepareRecommendationStep({ evaluation, messages: pair(call('read', 'reminders_list'), { status: 'read', content: 'x'.repeat(70000) }), step: 1 }), /presupuesto/);
});
test('transcript rejects foreign tools, unmatched/duplicate IDs, repeated reads and forged revision receipts', () => {
  const evaluation = input();
  for (const messages of [pair(call('native', 'reminders_propose_create', { text: 'fake' })), [pair(call('one', 'memory_read'))[0]],
    [...pair(call('one', 'memory_read')), ...pair(call('one', 'memory_read'))], [...pair(call('one', 'memory_read')), ...pair(call('two', 'memory_read'))]]) {
    assert.throws(() => recommendationTranscript(evaluation, messages, messages.filter(m => m.role === 'assistant').length));
  }
  evaluation.evidence = [{ id: 'goal', kind: 'commitment', origin: 'user', observedAt: evaluation.startedAt, validUntil: evaluation.expiresAt, text: 'Preparar un boceto.' }];
  const write = call('write', 'memory_update', { operation: 'write_document', expectedRevision: 2, document: 'MEMORY.md', text: '# Continuidad\nBoceto pendiente.', evidenceIds: ['goal'], basis: 'explicit' });
  assert.throws(() => recommendationTranscript(evaluation, pair(write, { status: 'committed', revision: 8 }), 1), /Revisión/);
  const prepared = prepareRecommendationStep({ evaluation, messages: pair(write, { status: 'committed', revision: 3 }), step: 1 });
  const data = JSON.parse(prepared.payload.messages[1].content);
  assert.equal(data.evaluation.memoryRevision, 3); assert.equal(memoryContext(prepared).files.memoryMd, '# Continuidad\nBoceto pendiente.');
});
test('decision validation rejects invented references, obsolete revisions and unconfirmed native claims', async () => {
  const evaluation = input(), prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const env = value => ({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) });
  const value = final(evaluation); assert.equal((await recommendationStep(env(value), prepared)).decision.status, 'recommend');
  // Decision-level faults reject the whole step.
  for (const mutate of [v => v.memoryRevision++, v => v.reason = 'Ya programé el aviso.']) {
    const bad = structuredClone(value); mutate(bad); await assert.rejects(recommendationStep(env(bad), prepared));
  }
  // A faulty idea is dropped without discarding a valid one beside it.
  for (const mutate of [v => v.candidates[0].evidenceIds = ['invented'], v => v.candidates[0].validUntil = 1, v => v.candidates[0].extra = 'unexpected']) {
    const bad = structuredClone(value); mutate(bad);
    bad.candidates.push({ ...structuredClone(value.candidates[0]), id: 'other-idea', title: 'Otra idea', action: 'Sal a caminar un momento.' });
    const output = await recommendationStep(env(bad), prepared);
    assert.deepEqual(output.decision.candidates.map(item => item.id), ['other-idea']);
  }
  await assert.rejects(recommendationStep({}, prepared));
});
test('fifth inference has a structured schema and no offered tools; completed receipts stay paired', () => {
  const evaluation = input(); const messages = [];
  for (let i = 0; i < 4; i++) {
    const write = call('write-' + i, 'memory_read');
    // Different revisions allow rereading; use failed writes with unique arguments instead to avoid redundant reads.
    evaluation.evidence.push({ id: 'goal-' + i, kind: 'commitment', origin: 'user', observedAt: evaluation.startedAt, validUntil: evaluation.expiresAt, text: 'Un pendiente declarado.' });
    write.function = { name: 'context_read', arguments: JSON.stringify({ evidenceIds: ['goal-' + i] }) };
    messages.push(...pair(write));
  }
  const prepared = prepareRecommendationStep({ evaluation, messages, step: 4 });
  assert.equal(prepared.payload.tools, undefined); assert(prepared.payload.response_format);
  const translated = converseInput(prepared.payload);
  assert(translated.outputConfig); assert.equal(translated.toolConfig, undefined);
  assert.deepEqual(JSON.parse(prepared.payload.messages[2].content).completedToolHistory, messages);
  assert(!prepared.payload.messages.some(message => message.role === 'tool' || message.tool_calls));
  assert.throws(() => prepareRecommendationStep({ evaluation, messages, step: 5 }));
});

test('operational metadata cannot authorize learning; explicit correction offers its source and current revision', () => {
  const evaluation = input();
  const source = (id, kind, text) => ({ id, kind, text, origin: 'user', observedAt: evaluation.startedAt, validUntil: evaluation.expiresAt });
  evaluation.evidence = [{ ...source('context:availability', 'indicator', '{"knownCommitmentsProvided":true}'), origin: 'emulator' }];
  let prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  assert.equal(prepared.payload.tools, undefined); assert(prepared.closing);
  evaluation.evidence.push(source('reply', 'feedback', '{"action":"corrected","text":"Prefiero la mañana"}'));
  prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const properties = prepared.payload.tools.find(tool => tool.function.name === 'memory_update').function.parameters.properties;
  assert.deepEqual(properties.evidenceIds.items.enum, ['reply']); assert.deepEqual(properties.basis.enum, ['explicit']);
  assert.deepEqual(properties.expectedRevision.enum, [2]);
  assert.equal(properties.text.enum, undefined, 'Source enums must never constrain the document text');
  const invalid = call('bad', 'memory_update', { operation: 'write_document', expectedRevision: 2, document: 'USER.md', text: '# Persona\nPrefiere la mañana.', evidenceIds: ['context:availability'], basis: 'observation' });
  assert.throws(() => recommendationTranscript(evaluation, pair(invalid), 1), /Fuente de memoria/);
});

test('decision accepts a single JSON fence, deduplicates sources and caps validity without reviving expired evidence', async () => {
  const evaluation = input(), now = Date.now();
  evaluation.evidence = [{ id: 'short', kind: 'declaration', origin: 'user', observedAt: evaluation.startedAt, validUntil: now + 10000, text: 'Un boceto.' }];
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const value = final(evaluation); value.candidates[0].evidenceIds = ['short', 'short']; value.candidates[0].validUntil = evaluation.expiresAt;
  const env = content => ({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content } }] }) });
  const output = await recommendationStep(env('```json\n' + JSON.stringify(value) + '\n```'), prepared);
  assert.equal(output.decision.candidates[0].validUntil, now + 10000); assert.deepEqual(output.decision.candidates[0].evidenceIds, ['short']);
  // Visible prose before ONE final decision is discarded; text after it still fails.
  assert.equal((await recommendationStep(env('Explanation\n```json\n' + JSON.stringify(value) + '\n```'), prepared)).decision.candidates[0].id, 'sketch');
  await assert.rejects(recommendationStep(env('```json\n' + JSON.stringify(value) + '\n```\nExplanation'), prepared), /Decision no válida/);
  value.candidates[0].validUntil = now - 1; assert.equal((await recommendationStep(env(JSON.stringify(value)), prepared)).decision.status, 'no_opportunity');
});

test('a rejected final decision gets one corrective retry without tools and naming only the broken rule', async () => {
  const evaluation = input(), value = final(evaluation);
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const calls = [];
  const env = { AI_COMPLETION: async payload => {
    calls.push(payload);
    return { choices: [{ message: { role: 'assistant', content: calls.length === 1 ? 'No es JSON' : JSON.stringify(value) } }] };
  } };
  const output = await recommendationStep(env, prepared);
  assert.equal(output.decision.status, 'recommend');
  assert.equal(calls.length, 2, 'one retry');
  const correction = calls[1].messages.at(-1);
  assert.equal(correction.role, 'user'); assert.match(correction.content, /Decision no válida/);
  assert.equal(calls[1].messages.at(-2).content, 'No es JSON');
  // A second invalid answer is final: no loop.
  let attempts = 0;
  await assert.rejects(recommendationStep({ AI_COMPLETION: async () => { attempts++; return { choices: [{ message: { role: 'assistant', content: 'No es JSON' } }] }; } }, prepared), /Decision no válida/);
  assert.equal(attempts, 2);
});

test('an unoffered tool request gets one corrective retry instead of discarding the evaluation', async () => {
  const evaluation = input(), value = final(evaluation);
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const calls = [];
  const env = { AI_COMPLETION: async payload => {
    calls.push(payload);
    return calls.length === 1
      ? { choices: [{ message: { role: 'assistant', tool_calls: [{ id: 'x1', type: 'function', function: { name: 'tool_that_does_not_exist', arguments: '{}' } }] } }] }
      : { choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] };
  } };
  const output = await recommendationStep(env, prepared);
  assert.equal(output.decision.status, 'recommend');
  assert.equal(calls.length, 2);
  assert.match(calls[1].messages.at(-1).content, /Herramienta no ofrecida/);
  assert.equal(calls[1].messages.at(-2).content, '(solicitud de herramienta rechazada)', 'the rejected tool call is not replayed');
});

test('feedback suppresses completed/dismissed exact content; changing timing does not reject the activity itself', async () => {
  const evaluation = input(), value = final(evaluation);
  const source = action => ({ id: 'reply', kind: 'feedback', origin: 'user', observedAt: evaluation.startedAt, validUntil: evaluation.expiresAt,
    text: JSON.stringify({ action, until: evaluation.expiresAt, proposal: { title: value.candidates[0].title, action: value.candidates[0].action } }) });
  for (const action of ['dismissed', 'completed', 'snoozed', 'corrected']) {
    evaluation.evidence = [source(action)];
    const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
    const output = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared);
    assert.equal(output.decision.status, action === 'corrected' ? 'recommend' : 'no_opportunity');
  }
});

test('verified CDMX sources are offered only with web search and an approximate location inside the metro area', () => {
  const evaluation = input(), at = evaluation.startedAt;
  const location = (latitude, longitude) => ({ id: 'location:' + at, kind: 'observation', origin: 'emulator', observedAt: at, validUntil: at + 300000,
    text: JSON.stringify({ kind: 'approximate_location', latitude, longitude, accuracyM: 1200 }) });
  const data = (evidence, names) => { evaluation.evidence = evidence;
    return JSON.parse(prepareRecommendationStep({ evaluation, messages: [], step: 0 }, Date.now(), names).payload.messages.find(message => message.role === 'user' && message.content.includes('"initialEvidence"')).content); };
  const cdmx = data([location(19.44, -99.14)], ['web_search']).localSources;
  assert(cdmx.some(item => item.site === 'cartelera.cdmx.gob.mx') && cdmx.every(item => item.site && item.use));
  assert.equal(data([location(19.44, -99.14)], []).localSources, undefined, 'no web tool, no sources');
  assert.equal(data([location(20.67, -103.35)], ['web_search']).localSources, undefined, 'outside Mexico City');
});

test('each candidate carries one icon from the closed list; missing or unknown icons fall back to general', async () => {
  const evaluation = input(), prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  assert(prepared.payload.messages[0].content.includes('book=librería'), 'icon guide is in the prompt');
  const run = async icon => { const value = final(evaluation); if (icon !== undefined) value.candidates[0].icon = icon;
    return (await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared)).decision.candidates[0].icon; };
  assert.equal(await run('book'), 'book');
  assert.equal(await run(undefined), 'general');
  assert.equal(await run('rocket'), 'general');
});

test('decision headline is optional, single-line, bounded and empty without recommendations', async () => {
  const evaluation = input(), prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const run = async (headline, status = 'recommend') => { const value = final(evaluation); if (headline !== undefined) value.headline = headline;
    if (status === 'no_opportunity') { value.status = status; value.candidates = []; }
    return (await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared)).decision.headline; };
  assert.equal(await run('Libros y  música\ncerca'), 'Libros y música cerca');
  assert.equal(await run(undefined), '', 'a missing headline never invalidates the decision');
  assert.equal(await run('x'.repeat(41)), '');
  assert.equal(await run('Algo', 'no_opportunity'), '');
});

test('visits that no longer fit are dropped; details for a later visit update the searched place', async () => {
  const receipt = (callId, places) => ({ role: 'tool', tool_call_id: callId, content: JSON.stringify({ version: 'external-result/1', callId, status: 'available', references: [],
    content: JSON.stringify({ data: places.map(([placeId, fit]) => ({ placeId, visit: { fit } })) }) }) });
  const messages = [{ role: 'assistant', content: null, tool_calls: [call('s', 'places_search', {})] },
    receipt('s', [['external:s:0', 'too_late'], ['external:s:1', 'ok'], ['external:s:2', 'closed'], ['external:s:3', 'too_late']]),
    { role: 'assistant', content: null, tool_calls: [call('d', 'place_details', { placeId: 'external:s:3', targetAt: 0 })] }, receipt('d', [['external:d:0', 'opens_later']])];
  assert.deepEqual([...unreachablePlaces(messages)].sort(), ['external:s:0', 'external:s:2']);
  const evaluation = input(), prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  prepared.transcript.messages = messages;
  const value = final(evaluation); value.headline = 'Un café cerca'; value.candidates[0].evidenceIds = ['document:USER.md', 'external:s:0'];
  const output = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared);
  assert.deepEqual([output.decision.status, output.decision.candidates.length, output.decision.headline], ['no_opportunity', 0, '']);
  assert.match(output.decision.reason, /ya no daban tiempo/);
});
test('each card carries the cited place as published by the provider, never the model text', () => {
  const content = places => JSON.stringify({ version: 'external-result/1', callId: 's', status: 'available', references: [], content: JSON.stringify({ data: places }) });
  const shop = { placeId: 'external:s:0', name: 'Librería Real', address: 'Madero 1, Centro', latitude: 19.43, longitude: -99.14,
    opening: { state: 'open', closesAt: '21:00' }, visit: { fit: 'ok' } };
  const later = { ...shop, placeId: 'external:s:1', name: 'Café Tarde', opening: { state: 'closed', opensAt: '17:00' }, visit: { fit: 'opens_later' } };
  const places = placeReceipts([{ role: 'tool', tool_call_id: 's', content: content([shop, later]) }]);
  assert.deepEqual(candidatePlace({ evidenceIds: ['document:USER.md', 'external:s:0'] }, places),
    { name: 'Librería Real', address: 'Madero 1, Centro', latitude: 19.43, longitude: -99.14, closesAt: '21:00', fit: 'ok' });
  assert.deepEqual(candidatePlace({ evidenceIds: ['external:s:1'] }, places).opensAt, '17:00');
  assert.equal(candidatePlace({ evidenceIds: ['document:USER.md'] }, places), null, 'no cited place, no map');
});
test('a watch clock slightly ahead of the server is tolerated; a large skew is still rejected', () => {
  const ahead = { ...input(), startedAt: Date.now() + 150 };
  ahead.expiresAt = ahead.startedAt + 590000;
  assert.doesNotThrow(() => prepareRecommendationStep({ evaluation: ahead, messages: [], step: 0 }));
  const far = { ...input(), startedAt: Date.now() + 360000 };
  far.expiresAt = far.startedAt + 590000;
  assert.throws(() => prepareRecommendationStep({ evaluation: far, messages: [], step: 0 }), /inválida/);
});
test('the «Ver más» detail allows up to 400 characters and an over-long one is cut at a sentence', async () => {
  const evaluation = input(), prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0 });
  const value = final(evaluation); value.candidates[0].reason = 'Una razón útil. '.repeat(20).trim();
  const run = async () => (await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(value) } }] }) }, prepared)).decision;
  assert.equal((await run()).candidates[0].reason, value.candidates[0].reason, 'about 300 characters fit');
  value.candidates[0].reason = 'Una razón útil y bastante más larga que se repite. '.repeat(12).trim();
  const cut = (await run()).candidates[0].reason;
  assert(Array.from(cut).length <= 400 && cut.endsWith('.'));
  assert.equal(sentenceCut('palabra '.repeat(80).trim(), 40).endsWith('…'), true);
});

test('an idea citing a transient web result or the approximate location keeps showing after them', async () => {
  const { candidateProblem, limitsIdea, limitsIdeaReference, CANDIDATE_VALIDITY_MS } = await import('@maniac-os/numa-core/recommendation/RecommendationEvaluation.ts');
  const now = Date.now();
  const input = { startedAt: now, dayPlan: undefined, evidence: [{ id: 'location:1', kind: 'observation', validUntil: now + 300000 }, { id: 'document:USER.md', kind: 'memory', validUntil: now + 99 * 3600000 }],
    externalEvidence: [{ id: 'external:web:0', kind: 'web', retention: 'transient_evaluation', validUntil: now + 600000 },
      { id: 'external:place:0', kind: 'place', retention: 'context_cache', validUntil: now + 7200000 }] };
  assert.equal(limitsIdea(input.evidence[0]), false); assert.equal(limitsIdeaReference(input.externalEvidence[0]), false); assert.equal(limitsIdeaReference(input.externalEvidence[1]), true);
  const idea = (validUntil, evidenceIds) => ({ id: 'idea', title: 'Concierto', action: 'Ve al concierto del Zócalo.', reason: 'Gratis hoy.', channel: 'app', validUntil, evidenceIds });
  const known = ['location:1', 'document:USER.md', 'external:web:0', 'external:place:0'];
  assert.equal(candidateProblem(idea(now + CANDIDATE_VALIDITY_MS, ['external:web:0', 'location:1']), input, now, known), '', 'web and location do not cut the idea short');
  assert.equal(candidateProblem(idea(now + 3 * 3600000, ['external:place:0']), input, now, known), 'candidate_outlives_source', 'a venue still ends at its closing time');
});

test('an idea the person already answered is replaced once by the model instead of leaving a local filler', async () => {
  const evaluation = input(), value = final(evaluation);
  evaluation.evidence = [{ id: 'reply', kind: 'feedback', origin: 'user', observedAt: evaluation.startedAt, validUntil: evaluation.expiresAt,
    text: JSON.stringify({ action: 'dismissed', until: evaluation.expiresAt, proposal: { title: value.candidates[0].title, action: value.candidates[0].action } }) }];
  const replacement = structuredClone(value);
  replacement.candidates[0].title = 'Otra idea distinta'; replacement.candidates[0].action = 'Haz otra cosa concreta.';
  const calls = [];
  const env = { AI_COMPLETION: async request => {
    calls.push(request);
    return { choices: [{ message: { role: 'assistant', content: JSON.stringify(calls.length === 1 ? value : replacement) } }] };
  } };
  const output = await recommendationStep(env, prepareRecommendationStep({ evaluation, messages: [], step: 0 }));
  assert.equal(calls.length, 2, 'one corrective call, never a loop');
  assert.match(calls[1].messages.at(-1).content, /Sustitúyelas por otras realmente distintas/);
  assert(!calls[1].messages.at(-1).content.includes(value.candidates[0].title), 'the correction names the rule, not the idea');
  assert.equal(output.decision.status, 'recommend'); assert.equal(output.decision.candidates[0].title, 'Otra idea distinta');
});
