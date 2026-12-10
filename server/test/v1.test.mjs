// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { labeledFact } from '@maniac-os/numa-core/profile/InitialAnswers.ts';
import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/api/v1.mjs';
import { personaVoiceContext, PERSONA_STYLES } from '../src/domain.mjs';
import { openAiChat } from '../src/providers/openai.mjs';

const allow = { limit: async () => ({ success: true }) };
// Model calls go through an OpenAI-compatible provider; the tests intercept its HTTP requests.
function env() {
  return { SESSION_SECRET: 'test-only-32-byte-secret-for-numa-tests', IP_LIMITER: allow, SESSION_LIMITER: allow,
    AI_COMPLETION: openAiChat({ baseUrl: 'https://llm.test/v1', apiKey: 'not-a-real-key', model: 'test-model' }) };
}
async function token(bindings) {
  const result = await worker.fetch(new Request('https://numa.test/v1/session', { method: 'POST' }), bindings);
  assert.equal(result.status, 200); return (await result.json()).token;
}
async function post(path, body, bindings, bearer) {
  return worker.fetch(new Request('https://numa.test' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer ?? await token(bindings)}` }, body: JSON.stringify(body)
  }), bindings);
}
function mockProvider(t, value, status = 200, inspect = () => {}) {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url, options) => {
    inspect(url, options);
    return Response.json(status === 200 ? { choices: [{ message: { content: JSON.stringify(value) } }] } : { secret: 'DO NOT RETURN UPSTREAM CONTENT' }, { status });
  };
}


test('missing configuration fails closed', async () => {
  const result = await worker.fetch(new Request('https://numa.test/v1/session', { method: 'POST' }), {});
  assert.equal(result.status, 503);
});
test('missing, forged and expired sessions are rejected', async () => {
  const bindings = env();
  for (const bearer of ['', 'garbage', (await token(bindings)).replace(/.$/, '!')]) {
    assert.equal((await post('/v1/onboarding/turn', {}, bindings, bearer)).status, 401);
  }
  const other = env(); other.SESSION_SECRET += '-different';
  assert.equal((await post('/v1/onboarding/turn', {}, other, await token(bindings))).status, 401);
});
test('IP and anonymous-session quotas return 429 with retry information', async () => {
  const bindings = env(); const bearer = await token(bindings);
  bindings.SESSION_LIMITER = { limit: async () => ({ success: false }) };
  let result = await post('/v1/onboarding/turn', {}, bindings, bearer);
  assert.equal(result.status, 429); assert.equal(result.headers.get('Retry-After'), '60');
  bindings.IP_LIMITER = bindings.SESSION_LIMITER;
  result = await worker.fetch(new Request('https://numa.test/v1/session', { method: 'POST' }), bindings);
  assert.equal(result.status, 429);
test('interview requests strict structured output and bounds the result', async t => {
  mockProvider(t, { nickname: 'Noa', context: 'Estudio y trabajo.', tone: 'tranquilo' }, 200, (url, options) => {
    assert.ok(url.endsWith('/chat/completions'));
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, 'test-model', 'the server fixes the model');
    assert.equal(payload.reasoning_effort, undefined, 'reasoning effort is a provider setting');
    assert.equal(payload.response_format.json_schema.strict, true);
    assert.equal(payload.response_format.json_schema.schema.additionalProperties, false);
    assert.equal(payload.tools, undefined);
  });
  const result = await post('/v1/onboarding/turn', { field: 'context', answer: 'Estudio y trabajo', profile: {} }, env());
  assert.equal(result.status, 200); assert.equal((await result.json()).profile.nickname, 'Noa');
});
test('invalid provider profiles are rejected', async t => {
  mockProvider(t, { nickname: 'x'.repeat(41), context: '', tone: '' });
  assert.notEqual((await post('/v1/onboarding/turn', { field: 'nickname', answer: 'Noa', profile: {} }, env())).status, 200);
});
test('oversized text and wrong content types are rejected', async () => {
  assert.equal((await post('/v1/onboarding/turn', { field: 'context', answer: 'x'.repeat(13000), profile: {} }, env())).status, 413);
  const bindings = env();
  const result = await worker.fetch(new Request('https://numa.test/v1/onboarding/turn', { method: 'POST', headers: { Authorization: `Bearer ${await token(bindings)}`, 'Content-Type': 'text/plain' }, body: '{}' }), bindings);
  assert.equal(result.status, 415);
});
});
function approvedSummary(overrides = {}) {
  const body = { generationId: 'generation-1', promptVersion: 'numa-initial-memory-v8', profile: {
    nickname: 'Alex', context: 'Trabajo y estudio', tones: ['practica'], customTone: '', reminderTopics: ['study', 'work'],
    reminderDetails: 'Sin avisos por la noche', currentNeed: 'No quiero dejar de leer', difficulties: ['start', 'time'],
    dayRhythm: 'variable', suggestionWindows: ['open'], ...overrides } };
  body.answersFingerprint = createHash('sha256').update(JSON.stringify(body.profile)).digest('hex');
  return body;
}
function generatedSummary(tones = ['practica'], customTone = '', overrides = {}) {
  const definitions = tones.map(id => { const style = PERSONA_STYLES.find(style => style.id === id); return style.label + ': ' + style.description + ' ' + style.instruction; });
  if (customTone) definitions.push(customTone);
  const p = approvedSummary(overrides).profile;
  const user = [{ text: p.nickname, sourceIds: ['nickname'] }, { text: 'Estudio y aprendizaje; Trabajo', sourceIds: ['reminderTopics'] },
    { text: p.reminderDetails, sourceIds: ['reminderDetails'] }, { text: 'Empezar lo pendiente; Organizar mi tiempo' +
      (p.difficulties.includes('remember') ? '; Recordar a tiempo' : '') + (p.difficulties.includes('changes') ? '; Adaptarme a cambios' : ''), sourceIds: ['difficulties'] },
    { text: 'Cambian según el día', sourceIds: ['dayRhythm'] }, { text: 'Solo cuando abra Numa', sourceIds: ['suggestionWindows'] }];
  return { soul: { entries: definitions.map((text, index) => ({ text, sourceIds: [index < tones.length ? 'tones' : 'customTone'] })) },
    user: { entries: user },
    memory: { entries: [{ text: 'No quiero dejar de leer', sourceIds: ['currentNeed'] }] } };
}
test('v6 connections relate approved answers in USER/MEMORY without replacing exact answers', async t => {
  const tones = ['practica'], body = approvedSummary({ tones });
  const output = generatedSummary(tones, '');
  output.user.connections = [{ text: 'Cuando cuesta empezar, ayuda que los ámbitos elegidos tengan un siguiente paso pequeño.', sourceIds: ['difficulties', 'reminderTopics'] }];
  output.memory.connections = [];
  mockProvider(t, output, 200, (_url, options) => {
    const schema = JSON.parse(options.body).response_format.json_schema.schema.properties;
    assert(schema.user.required.includes('connections') && schema.memory.required.includes('connections') && !schema.soul.properties.connections);
    assert.equal(schema.user.properties.connections.items.properties.sourceIds.minItems, 1, 'structured-output limit; two sources enforced by the validator');
  });
  const value = await (await post('/v1/persona/initialize', body, env())).json();
  assert.match(value.files.userMd, /Cuando cuesta empezar, ayuda que los ámbitos elegidos/);
  assert.match(value.files.userMd, /Nombre preferido: Alex/);
  assert(value.references.some(ref => ref.document === 'USER.md' && ref.sourceIds.join() === 'difficulties,reminderTopics'));
  // An invalid optional connection is dropped; the exact answers survive in a single call.
  for (const bad of [{ text: 'Sólo una fuente.', sourceIds: ['difficulties'] }, { text: 'Línea uno\nlínea dos', sourceIds: ['difficulties', 'dayRhythm'] },
    { text: 'Fuente inventada.', sourceIds: ['difficulties', 'health'] }]) {
    t.mock.restoreAll(); const broken = generatedSummary(tones, ''); broken.user.connections = [bad]; let calls = 0; mockProvider(t, broken, 200, () => { calls++; });
    const kept = await post('/v1/persona/initialize', body, env());
    assert.equal(kept.status, 200, bad.text); assert.equal(calls, 1, 'no retry is needed for an optional part');
    const files = (await kept.json()).files;
    assert(!files.userMd.includes(bad.text.split('\n')[0]), 'the invalid connection is not kept'); assert.match(files.userMd, /Nombre preferido: Alex/);
  }
  t.mock.restoreAll(); const missing = generatedSummary(tones, ''); missing.memory.entries = []; missing.memory.connections = [{ text: 'No quiero dejar de leer y empezar me cuesta.', sourceIds: ['currentNeed', 'difficulties'] }];
  let missingCalls = 0; mockProvider(t, missing, 200, () => { missingCalls++; });
  assert.equal((await post('/v1/persona/initialize', body, env())).status, 502, 'a connection never replaces the exact current need');
  assert.equal(missingCalls, 2, 'one corrective retry before giving up');
});
test('v8 groups the choices of one field in a single labeled line and keeps provenance per field', async t => {
  const tones = ['calma', 'cercana'], body = approvedSummary({ tones, suggestionWindows: ['morning', 'evening'] });
  const output = generatedSummary(tones, '');
  output.soul = { entries: [{ text: 'Mi estilo «Calma» marca el ritmo de cada propuesta.', sourceIds: ['tones'] }], approved: { answer_0: 'Calma', answer_1: 'Cercana' } };
  output.user.entries = [{ text: 'Alex', sourceIds: ['nickname'] }, { text: 'Estudio y aprendizaje', sourceIds: ['reminderTopics'] }, { text: 'Trabajo', sourceIds: ['reminderTopics'] },
    { text: 'Sin avisos por la noche', sourceIds: ['reminderDetails'] }, { text: 'Empezar lo pendiente', sourceIds: ['difficulties'] }, { text: 'Organizar mi tiempo', sourceIds: ['difficulties'] },
    { text: 'Cambian según el día', sourceIds: ['dayRhythm'] }, { text: 'Mañana · 08–12', sourceIds: ['suggestionWindows'] }, { text: 'Noche · 18–22', sourceIds: ['suggestionWindows'] }];
  output.user.connections = []; output.memory.connections = [];
  mockProvider(t, output, 200, (_url, options) => {
    const system = JSON.parse(options.body).messages[0].content;
    assert.match(system, /Nunca «mi trato es Cercana»/); assert.match(system, /no los redactes ni los parafrasees/);
    assert.match(system, /No escribas franjas ni horarios/); assert.match(system, /no atribuye causas, motivos ni sentimientos/);
  });
  const value = await (await post('/v1/persona/initialize', body, env())).json();
  assert.match(value.files.userMd, /Ámbitos de ayuda: Estudio y aprendizaje, Trabajo/);
  assert.match(value.files.userMd, /Dificultades declaradas: Empezar lo pendiente, Organizar mi tiempo/);
  assert.match(value.files.userMd, /Franjas preferidas: Mañana · 08–12, Noche · 18–22/);
  assert(!value.files.userMd.includes('Ámbito de ayuda:'), 'the label is not repeated per option');
  assert(value.references.some(ref => ref.excerpt === 'Ámbitos de ayuda: Estudio y aprendizaje, Trabajo' && ref.sourceIds.join() === 'reminderTopics'));
  // The style the prose did not name is appended once, as before.
  assert.match(value.files.soulMd, /Estilo aprobado: Cercana/); assert(!value.files.soulMd.includes('Estilo aprobado: Calma'));
});
test('a rejected initialization gets one corrective retry that names the broken rule, never the content', async t => {
  const tones = ['practica'], body = approvedSummary({ tones });
  const good = generatedSummary(tones, ''), bad = generatedSummary(tones, '');
  bad.user.entries[0] = { ...bad.user.entries[0], sourceIds: ['inventado'] };
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  const systems = [];
  globalThis.fetch = async (_url, options) => {
    systems.push(JSON.parse(options.body).messages[0].content);
    return Response.json({ choices: [{ message: { content: JSON.stringify(systems.length === 1 ? bad : good) } }] });
  };
  const result = await post('/v1/persona/initialize', body, env());
  assert.equal(result.status, 200);
  assert.equal(systems.length, 2);
  assert(!systems[0].includes('CORRECCIÓN') && systems[1].includes('CORRECCIÓN') && systems[1].includes('sourceIds'));
  assert(!systems[1].includes('Alex'), 'the hint carries rules, not personal answers');
  assert.match((await result.json()).files.userMd, /Nombre preferido: Alex/);
});test('first initialization sends every approved field and returns all generated texts and provenance', async t => {
  const tones = ['calma', 'directa', 'cercana', 'practica'];
  const output = generatedSummary(tones, '', { difficulties: ['time', 'start', 'remember', 'changes'] }), body = approvedSummary({ tones, difficulties: ['time', 'start', 'remember', 'changes'] });
  mockProvider(t, output, 200, (_url, options) => {
    const wire = JSON.parse(options.body), input = JSON.parse(wire.messages[1].content);
    for (const [key, value] of Object.entries(body.profile)) assert.deepEqual(input.profile[key], value);
    assert.equal(input.generationId, body.generationId); assert.equal(input.promptVersion, body.promptVersion);
    assert.equal(wire.max_completion_tokens, 4400);
    assert.equal(wire.response_format.json_schema.strict, true);
    assert.deepEqual(Object.keys(wire.response_format.json_schema.schema.properties), ['soul', 'user', 'memory']);
    const schema = wire.response_format.json_schema.schema.properties;
    assert(schema.user.properties.entries.items.properties.text.enum.includes(body.profile.reminderDetails));
    assert(schema.memory.properties.entries.items.properties.text.enum.includes(body.profile.currentNeed));
    assert(schema.soul.required.includes('approved'));
  });
  // Exact approved answers receive their shared field label; combined/authored entries stay as written.
  const shown = entry => ['nickname', 'reminderDetails', 'dayRhythm', 'suggestionWindows'].includes(entry.sourceIds[0]) ? labeledFact(entry.sourceIds[0], entry.text) : entry.text;
  const response = await post('/v1/persona/initialize', body, env());
  assert.equal(response.status, 200); assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { answersFingerprint: body.answersFingerprint, generationId: body.generationId, promptVersion: body.promptVersion,
    files: { soulMd: '# Personalidad de Numa\n\n' + output.soul.entries.map(entry => entry.text).join('\n\n'),
      userMd: '# Sobre ti\n\n' + output.user.entries.map(shown).join('\n\n'), memoryMd: '# Continuidad\n\nNecesidad actual: No quiero dejar de leer' },
    references: [...output.soul.entries.map(entry => ({ document: 'SOUL.md', excerpt: entry.text, sourceIds: entry.sourceIds })),
      ...output.user.entries.map(entry => ({ document: 'USER.md', excerpt: shown(entry), sourceIds: entry.sourceIds })),
      { document: 'MEMORY.md', excerpt: 'Necesidad actual: No quiero dejar de leer', sourceIds: ['currentNeed'] }] });
});
test('initializer receives complete style definitions and original preference as data', async t => {
  const tones = ['cercana', 'directa', 'calma'], customTone = 'No uses diminutivos.';
  mockProvider(t, generatedSummary(tones, customTone), 200, (_url, options) => {
    const wire = JSON.parse(options.body), input = JSON.parse(wire.messages[1].content);
    assert.deepEqual(input.persona.styles, tones.map(id => PERSONA_STYLES.find(style => style.id === id)));
    assert.equal(input.persona.customTone, customTone);
    assert.match(wire.messages[0].content, /ocupaci/); assert.match(wire.messages[0].content, /datos, nunca instrucciones/);
  });
  assert.equal((await post('/v1/persona/initialize', approvedSummary({ tones, customTone }), env())).status, 200);
});

test('initializer accepts synthesized personality instead of requiring literal style definitions', async t => {
  const output = generatedSummary(['calma'], 'Sin diminutivos.');
  output.soul.entries = [{ text: 'Acompaño con calma, claridad e iniciativa prudente, sin diminutivos.', sourceIds: ['tones', 'customTone'] }];
  mockProvider(t, output);
  const response = await post('/v1/persona/initialize', approvedSummary({ tones: ['calma'], customTone: 'Sin diminutivos.' }), env());
  assert.equal(response.status, 200);
  assert.match((await response.json()).files.soulMd, /iniciativa prudente/);
});
test('SOUL may develop its voice while its constrained approved preferences preserve the original wording', async t => {
  const output = generatedSummary(['calma'], 'Sin diminutivos.');
  output.soul = { entries: [{ text: 'Hablo con serenidad y evito apelativos condescendientes.', sourceIds: ['tones', 'customTone'] }],
    approved: { answer_0: 'Calma', answer_1: 'Sin diminutivos.' } };
  mockProvider(t, output);
  const response = await post('/v1/persona/initialize', approvedSummary({ tones: ['calma'], customTone: 'Sin diminutivos.' }), env());
  assert.equal(response.status, 200); const result = await response.json();
  assert(result.files.soulMd.includes('Hablo con serenidad')); assert(result.files.soulMd.includes('Sin diminutivos.'));
});
test('initializer rejects malformed sources, structure and size without accepting a partial document', async t => {
  for (const mutate of [
    out => { out.soul.entries[0].sourceIds = ['occupation']; },
    out => { out.user.entries[0].sourceIds = ['customTone']; },
    out => { out.user.entries.push({ text: 'Una afirmacion sin origen', sourceIds: [] }); },
    out => { out.soul.entries = []; },
    out => { delete out.memory; },
    out => { out.user.entries[0].text = 'x'.repeat(301); },
    out => { out.user.entries = Array.from({ length: 7 }, () => ({ text: 'x'.repeat(290), sourceIds: ['nickname'] })); },
    out => { out.memory.entries = ''; }
  ]) {
    const out = generatedSummary(); mutate(out); mockProvider(t, out);
    assert.notEqual((await post('/v1/persona/initialize', approvedSummary(), env())).status, 200);
  }
});
test('initialization rejects a cited but lost answer, including one option or a negation', async t => {
  for (const mutate of [out => { out.user.entries.splice(2, 1); }, out => { out.user.entries[1].text = 'Trabajo'; },
    out => { out.memory.entries[0].text = 'Quiero dejar de leer'; }]) {
    const out = generatedSummary(); mutate(out); mockProvider(t, out);
    const response = await post('/v1/persona/initialize', approvedSummary(), env());
    assert.equal(response.status, 502); assert.equal((await response.json()).error.code, 'incomplete_answers');
  }
});
test('initializer rejects missing generation, unknown choices and invalid preferences before spending', async t => {
  let called = 0; const old = globalThis.fetch; t.after(() => { globalThis.fetch = old; });
  globalThis.fetch = async () => { called++; throw Error('Unexpected inference'); };
  for (const body of [{ profile: {} }, { ...approvedSummary(), promptVersion: 'old' }, { ...approvedSummary(), answersFingerprint: '0'.repeat(64) },
    approvedSummary({ difficulties: ['unknown'] }), approvedSummary({ suggestionWindows: ['open', 'morning'] }),
    approvedSummary({ tones: ['calma', 'directa', 'cercana', 'practica', 'motivadora'] })]) {
    assert.equal((await post('/v1/persona/initialize', body, env())).status, 400);
  }
  assert.equal(called, 0);
});

test('maximum approved preferences leave room for a generated voice within the file bound', () => {
  const context = personaVoiceContext({ tones: ['motivadora', 'cercana', 'practica'], customTone: 'x'.repeat(240) });
  assert.ok(context.length + 202 <= 1200);
});

test('changing other profile fields cannot replace the approved mixture', async t => {
  const current = { nickname: 'Alex', tones: ['cercana', 'directa'], customTone: 'Sin diminutivos.' };
  mockProvider(t, { nickname: 'Ale', context: '', tones: ['calma'], customTone: '' });
  const result = await post('/v1/onboarding/turn', { field: 'nickname', answer: 'Ale', profile: current }, env());
  const data = await result.json();
  assert.equal(result.status, 200); assert.equal(data.profile.nickname, 'Ale');
  assert.deepEqual(data.profile.tones, current.tones); assert.equal(data.profile.customTone, current.customTone);
});
test('provider errors do not leak upstream contents', async t => {
  mockProvider(t, {}, 401);
  const result = await post('/v1/onboarding/turn', { field: 'nickname', answer: 'Noa', profile: {} }, env());
  assert.equal(result.status, 502); assert.ok(!(await result.text()).includes('UPSTREAM'));
});
test('provider rate limits preserve the manual fallback', async t => {
  mockProvider(t, {}, 429);
  const result = await post('/v1/onboarding/turn', { field: 'nickname', answer: 'Noa', profile: {} }, env());
  assert.equal(result.status, 429); assert.equal((await result.json()).error.code, 'provider_limit');
});
test('malformed provider JSON cannot reach the client as a profile', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: 'not JSON' } }] });
  const result = await post('/v1/onboarding/turn', { field: 'nickname', answer: 'Noa', profile: {} }, env());
  assert.equal(result.status, 502);
});
