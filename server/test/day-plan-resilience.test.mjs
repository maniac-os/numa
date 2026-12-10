// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { externalFixture } from './helpers/external-runtime.mjs';
import { runLikeWatch, scriptedModel, toolCall, offeredTools, finalStep, decisionIdentity, simulatedProviders } from './helpers/day-plan-client.mjs';
import { newDayPlan, dayKey, dayDateOffset, dayAt, dayResultProblem } from '@maniac-os/numa-core/dayplan/DayPlan.ts';
import { decisionProblem } from '@maniac-os/numa-core/recommendation/RecommendationEvaluation.ts';
import { prepareRecommendationStep, recommendationStep } from '../src/recommendation/agent.mjs';
import { locationFor, locationAnchor } from '../src/external/results.mjs';
import { converseInput, MAX_CONVERSE_INPUT_BYTES } from '../src/providers/bedrock.mjs';
import { ApiError } from '../src/domain.mjs';
import { DAY_PLAN_INPUT_BYTES } from '@maniac-os/numa-core/recommendation/RecommendationEvaluation.ts';

// Deterministic replays of failures observed with day plans. Each scripted model repeats what a real model
// did; the client evaluation loop from packages/core runs unchanged against the server.
const zone = 'America/Mexico_City';
// Wednesday 2026-03-11 10:00 in Mexico City: fixed so today's windows never cross midnight in CI.
const FIXED = Date.UTC(2026, 2, 11, 16, 0);
const files = { soulMd: '# Numa\nAcompaña con calma, sin afirmar disponibilidad.', userMd: '# Persona ficticia\nDisfruta dibujar, leer, el café y los museos. Prefiere caminar.',
  memoryMd: '# Continuidad ficticia\nQuiere un día tranquilo con algo de cultura.' };
const tomorrow = now => dayDateOffset(dayKey(now, zone), 1);
const personal = (id, startAt, endAt, title) => ({ id, title, action: title + ' donde estés, con calma y sin prisa.', reason: 'Encaja con lo que disfrutas según tus notas.',
  icon: 'task', evidenceIds: ['document:USER.md'], validUntil: Date.now() + 600000, channel: 'app', startAt, endAt, setting: 'where_you_are', openingHours: '', fixedTime: false });
const venue = (id, evidenceIds, startAt, endAt, title) => ({ ...personal(id, startAt, endAt, title), action: 'Visita ' + title + ' con tiempo suficiente.', evidenceIds, setting: 'venue' });
const plan = (payload, candidates, extra = {}) => ({ ...decisionIdentity(payload), status: 'recommend', reason: 'Un día tranquilo con tiempo entre actividades.', headline: 'Tu plan',
  reviewStatus: 'compatible', targetDate: tomorrow(Date.now()), scheduleAdjustments: [], candidates, ...extra });
const answer = (decision, payload) => ({ content: JSON.stringify(typeof decision === 'function' ? decision(payload) : decision) });
const placeIds = payload => payload.messages.filter(message => message.role === 'tool').flatMap(message => {
  try { return (JSON.parse(message.content).data || []).map(item => item.placeId).filter(Boolean); } catch { return []; }
});
const usedTool = (payload, name) => payload.messages.some(message => message.tool_calls?.some(call => call.function.name === name));

function scenario(t, { location = 'fresh', ageMs = 0 } = {}) {
  const h = externalFixture(t, simulatedProviders({ zone }));
  delete h.env.WEATHERAPI_API_KEY;
  const now = Date.now(), observedAt = now - ageMs;
  Object.assign(h.input, { id: 'resilience', startedAt: now, expiresAt: now + 600000, memoryRevision: 0, timeZone: zone, files: { ...files } });
  h.input.evidence = location === 'none' ? [] : [{ id: 'location:' + observedAt, kind: 'observation', origin: 'emulator', observedAt, validUntil: observedAt + 3600000,
    text: JSON.stringify({ kind: 'approximate_location', latitude: 19.43, longitude: -99.13, accuracyM: 1200 }) }];
  h.input.dayPlan = { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('plan-resilience', now, zone), activityId: '', correction: '', requestedAt: now,
    maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' };
  h.clock.now = now;
  return h;
}
const sync = h => () => { h.clock.now = Date.now(); };
function assertAccepted(outcome, http, input) {
  assert.deepEqual(http.filter(entry => entry.status >= 400), [], 'no HTTP error: ' + JSON.stringify(http));
  assert.equal(outcome.status, 'validated', JSON.stringify({ outcome, http }));
  if (outcome.decision.status === 'recommend') {
    assert.equal(decisionProblem(outcome.decision, input, input.memoryRevision, Date.now()), '');
    assert.equal(dayResultProblem(input.dayPlan, outcome.decision.dayActivities, Date.now(), outcome.decision.targetDate), '');
  }
}

test('without a fresh location the step offers no web or venues and says so', t => {
  const h = scenario(t, { location: 'none' });
  const prepared = prepareRecommendationStep({ evaluation: h.input, messages: [], step: 0, remainingInferences: 8, canRepair: true }, Date.now(), h.runtime.available(h.input, 'owner'));
  assert(!offeredTools(prepared.payload).includes('web_search'));
  assert.deepEqual(JSON.parse(prepared.payload.messages[1].content).outputContract.properties.candidates.items.properties.setting.enum, ['where_you_are']);
  assert(prepared.payload.messages.some(message => message.role === 'user' && message.content.includes('no hay una ubicación vigente autorizada')));
  assert(!prepared.payload.messages[0].content.includes('places_search admite'), 'no external guide without external tools');
  // With a fresh location the step is unchanged, except that a web event without a located venue is not proposed.
  const located = scenario(t);
  const normal = prepareRecommendationStep({ evaluation: located.input, messages: [], step: 0, remainingInferences: 8, canRepair: true }, Date.now(), located.runtime.available(located.input, 'owner'));
  assert(['places_search', 'web_search'].every(name => offeredTools(normal.payload).includes(name)));
  assert.deepEqual(JSON.parse(normal.payload.messages[1].content).outputContract.properties.candidates.items.properties.setting.enum, ['where_you_are', 'venue']);
  assert(normal.payload.messages[0].content.includes('no propongas ese evento'));
  assert(!normal.payload.messages.some(message => message.role === 'user' && message.content.includes('no hay una ubicación vigente autorizada')));
});

test('without a fresh location a cooperative model plans personal activities in one inference', async t => {
  const h = scenario(t, { location: 'none' });
  const model = scriptedModel(payload => {
    const day = tomorrow(Date.now());
    return answer(plan(payload, [personal('dibujo', dayAt(day, zone, 10), dayAt(day, zone, 11), 'Dibuja un boceto'), personal('lectura', dayAt(day, zone, 12), dayAt(day, zone, 13), 'Lee un capítulo'),
      personal('paseo', dayAt(day, zone, 17), dayAt(day, zone, 18), 'Camina un rato')]));
  });
  const { outcome, http } = await runLikeWatch({ input: h.input, runtime: h.runtime, complete: model.complete, tick: sync(h) });
  assertAccepted(outcome, http, h.input);
  assert.equal(model.calls.length, 1);
  assert.equal(outcome.decision.dayActivities.length, 3);
});

test('without a fresh location the plan offers no venues and a visit proposed twice does not end it', async t => {
  const h = scenario(t, { location: 'none' });
  const model = scriptedModel(payload => {
    if (!finalStep(payload) && offeredTools(payload).includes('web_search') && !usedTool(payload, 'web_search'))
      return { tool_calls: [toolCall('web0', 'web_search', { query: 'conciertos gratuitos hoy ciudad de mexico' })] };
    const day = tomorrow(Date.now());
    return answer(plan(payload, [venue('concierto', ['document:USER.md'], dayAt(day, zone, 17), dayAt(day, zone, 19), 'el concierto de jazz'),
      personal('dibujo', dayAt(day, zone, 10), dayAt(day, zone, 11), 'Dibuja un boceto'), personal('lectura', dayAt(day, zone, 12), dayAt(day, zone, 13), 'Lee un capítulo')]));
  });
  const { outcome, http } = await runLikeWatch({ input: h.input, runtime: h.runtime, complete: model.complete, tick: sync(h) });
  assertAccepted(outcome, http, h.input);
  assert.equal(outcome.decision.status, 'recommend');
  assert(outcome.decision.dayActivities.every(item => !item.place), 'only activities where the person is');
  assert(outcome.decision.dayActivities.length >= 2);
  // The model is told the truth: no web, no venue setting, no external guide.
  const first = model.calls[0], data = JSON.parse(first.messages[1].content);
  assert(!offeredTools(first).includes('web_search'));
  assert.deepEqual(data.outputContract.properties.candidates.items.properties.setting.enum, ['where_you_are']);
});

test('a plan made only of unverifiable visits ends as a valid no_opportunity, never an HTTP error', async t => {
  const h = scenario(t, { location: 'none' });
  const model = scriptedModel(payload => {
    const day = tomorrow(Date.now());
    return answer(plan(payload, [venue('concierto', ['document:USER.md'], dayAt(day, zone, 17), dayAt(day, zone, 19), 'el concierto de jazz')]));
  });
  const { outcome, http } = await runLikeWatch({ input: h.input, runtime: h.runtime, complete: model.complete, tick: sync(h) });
  assertAccepted(outcome, http, h.input);
  assert.equal(outcome.decision.status, 'no_opportunity');
  assert.deepEqual(outcome.decision.candidates, []);
});

test('an authorized location fresh at the start keeps the place tools for the whole plan', async t => {
  // The fix was 298.5 s old when the plan started; by step 2 it is older than five minutes.
  const h = scenario(t, { ageMs: 298500 });
  const locationId = h.input.evidence[0].id;
  const model = scriptedModel(async payload => {
    const day = tomorrow(Date.now()), ids = placeIds(payload);
    if (!usedTool(payload, 'places_search')) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      return { tool_calls: [toolCall('search0', 'places_search', { locationEvidenceId: locationId, targetAt: dayAt(day, zone, 10), category: 'catering.cafe,entertainment.museum', name: '', radiusM: 3000, limit: 4 })] };
    }
    if (!finalStep(payload) && !usedTool(payload, 'place_details'))
      return { tool_calls: [toolCall('details0', 'place_details', { placeId: ids[0], targetAt: dayAt(day, zone, 10) }), toolCall('details1', 'place_details', { placeId: ids[1], targetAt: dayAt(day, zone, 12) })] };
    if (!finalStep(payload) && !usedTool(payload, 'route_estimate'))
      return { tool_calls: [toolCall('route0', 'route_estimate', { locationEvidenceId: locationId, placeIds: ids.slice(0, 2), mode: 'walk', targetAt: dayAt(day, zone, 10) })] };
    return answer(plan(payload, [venue('cafe', [ids[0], 'document:USER.md'], dayAt(day, zone, 10), dayAt(day, zone, 11), 'el café'),
      venue('museo', [ids[1], 'document:USER.md'], dayAt(day, zone, 12), dayAt(day, zone, 14), 'el museo'),
      // In production the last answer also carried a visit the receipts never verified.
      ...(finalStep(payload) ? [venue('mirador', ['document:USER.md'], dayAt(day, zone, 16), dayAt(day, zone, 17), 'el mirador')] : []),
      personal('dibujo', dayAt(day, zone, 18), dayAt(day, zone, 19), 'Dibuja lo que viste')]));
  });
  const { outcome, http } = await runLikeWatch({ input: h.input, runtime: h.runtime, complete: model.complete, tick: sync(h) });
  assertAccepted(outcome, http, h.input);
  assert(http.slice(1).every(entry => entry.offered.includes('place_details')), 'place tools stay offered: ' + JSON.stringify(http));
  assert(outcome.decision.dayActivities.filter(item => item.place).length >= 2);
  assert(http.every(entry => !entry.retry), 'no corrective repair was needed');
});

test('the location is judged at the start of the evaluation, never beyond its expiry', t => {
  const h = scenario(t, { ageMs: 280000 }), id = h.input.evidence[0].id;
  h.clock.now = h.input.startedAt + 40000;
  assert(h.runtime.available(h.input, 'owner').includes('places_search'), 'a fix fresh at the start keeps the place tools');
  assert.notEqual(locationFor(h.input, id, h.clock.now), null);
  // Stale when the plan started, or after the evaluation expired: no place tools.
  assert.equal(locationFor({ ...h.input, evidence: [{ ...h.input.evidence[0], observedAt: h.input.startedAt - 301000 }] }, id, h.clock.now), null);
  assert.equal(locationFor(h.input, id, h.input.expiresAt + 1000), null);
  assert.equal(locationAnchor({ startedAt: h.clock.now + 1000, expiresAt: h.clock.now + 600000 }, h.clock.now), h.clock.now, 'a start in the future is not trusted');
});

test('tool calls that are not offered are dropped without spending a corrective retry', async () => {
  const h = { now: Date.now() };
  const evaluation = { version: 'recommendation-evaluation/1', id: 'hygiene', startedAt: h.now, expiresAt: h.now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files, evidence: [{ id: 'location:1', kind: 'observation', origin: 'emulator', observedAt: h.now, validUntil: h.now + 3600000,
      text: JSON.stringify({ kind: 'approximate_location', latitude: 19.43, longitude: -99.13, accuracyM: 1200 }) }], sources: [], externalEvidence: [],
    dayPlan: { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('plan', h.now, zone), activityId: '', correction: '', requestedAt: h.now, maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' } };
  const targetAt = dayAt(tomorrow(h.now), zone, 10);
  const model = scriptedModel(() => ({ tool_calls: [toolCall('search0', 'places_search', { locationEvidenceId: 'location:1', targetAt, category: 'catering.cafe', name: '', radiusM: 3000, limit: 4 }),
    toolCall('details0', 'place_details', { placeId: 'external:search0:0', targetAt })] }));
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0, remainingInferences: 8, canRepair: true }, Date.now(), ['places_search', 'web_search']);
  const result = await recommendationStep({ AI_COMPLETION: model.complete }, prepared);
  assert.equal(result.receipt.providerCalls, 1);
  assert.deepEqual(result.message.tool_calls.map(call => call.function.name), ['places_search']);
});

test('a kept neighbour unreachable after a new activity drops that activity instead of the plan', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: FIXED });
  const now = Date.now(), date = dayKey(now, zone), when = (hour, minute = 0) => dayAt(date, zone, hour, minute);
  const kept = { id: 'museo-guardado', title: 'Recorrer el museo', action: 'Recorre la sala principal del museo con calma.', reason: 'Lo elegiste para hoy.', icon: 'task',
    startAt: when(12), endAt: when(13), source: 'agent', evidenceIds: [], place: { name: 'Museo guardado de prueba', address: 'Dirección pública ficticia', latitude: 19.44, longitude: -99.14, fit: 'ok' },
    opening: 'open', checkedAt: now - 3600000, attribution: 'Geoapify · © OpenStreetMap',
    travel: { from: 'approximate_area', mode: 'walk', minutes: 20, allowanceMin: 30, approximateOrigin: true, checkedAt: now - 3600000 } };
  const past = { id: 'desayuno', title: 'Desayunar', action: 'Desayuna con calma.', reason: '', icon: 'task', startAt: when(8), endAt: when(9), source: 'agent', evidenceIds: [],
    opening: 'unknown', checkedAt: 0, attribution: '' };
  const evaluation = { version: 'recommendation-evaluation/1', id: 'remaining-kept', startedAt: now, expiresAt: now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files, evidence: [], sources: [], externalEvidence: [],
    dayPlan: { version: 'day-plan-request/2', operation: 'remaining', plan: { ...newDayPlan('plan-hoy', now, zone), activities: [past, kept] }, activityId: '', correction: '', requestedAt: now,
      maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' } };
  const model = scriptedModel(payload => answer(plan(payload, [personal('boceto', when(11), when(11, 55), 'Dibuja un boceto'), personal('lectura', when(14), when(15), 'Lee un capítulo')],
    { targetDate: date })));
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0, remainingInferences: 1, canRepair: true }, now, []);
  const result = await recommendationStep({ AI_COMPLETION: model.complete }, prepared);
  assert.deepEqual(result.decision.dayActivities.map(item => item.id), ['museo-guardado', 'remaining-kept-lectura']);
  assert.equal(dayResultProblem(evaluation.dayPlan, result.decision.dayActivities, now, date), '');
  assert.equal(decisionProblem(result.decision, evaluation, 0, now), '');
});

test('a kept activity soon after the start, with nothing new before it, does not block the plan', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: FIXED });
  const now = Date.now(), date = dayKey(now, zone), when = (hour, minute = 0) => dayAt(date, zone, hour, minute);
  const kept = { id: 'museo-pronto', title: 'Recorrer el museo', action: 'Recorre la sala principal del museo con calma.', reason: 'Lo elegiste para hoy.', icon: 'museum',
    startAt: when(10, 30), endAt: when(11, 30), source: 'agent', evidenceIds: [], place: { name: 'Museo guardado de prueba', address: 'Dirección pública ficticia', latitude: 19.44, longitude: -99.14, fit: 'ok' },
    opening: 'open', checkedAt: now - 3600000, attribution: 'Geoapify · © OpenStreetMap',
    travel: { from: 'approximate_area', mode: 'walk', minutes: 20, allowanceMin: 30, approximateOrigin: true, checkedAt: now - 3600000 } };
  const evaluation = { version: 'recommendation-evaluation/1', id: 'remaining-soon', startedAt: now, expiresAt: now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files, evidence: [], sources: [], externalEvidence: [],
    dayPlan: { version: 'day-plan-request/2', operation: 'remaining', plan: { ...newDayPlan('plan-hoy', now, zone), activities: [kept] }, activityId: '', correction: '', requestedAt: now,
      maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' } };
  const model = scriptedModel(payload => answer(plan(payload, [personal('lectura', when(14), when(15), 'Lee un capítulo'), personal('paseo', when(17), when(18), 'Camina un rato')], { targetDate: date })));
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0, remainingInferences: 6, canRepair: true }, now, []);
  const result = await recommendationStep({ AI_COMPLETION: model.complete }, prepared);
  assert.equal(result.receipt.providerCalls, 1, 'accepted without a correction');
  assert.deepEqual(result.decision.dayActivities.map(item => item.id), ['museo-pronto', 'remaining-soon-lectura', 'remaining-soon-paseo']);
  assert.equal(dayResultProblem(evaluation.dayPlan, result.decision.dayActivities, now, date), '');
});

function lastChanceTomorrow(t, candidates, { maxActivities = 4 } = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: FIXED });
  const now = Date.now();
  const evaluation = { version: 'recommendation-evaluation/1', id: 'last-chance', startedAt: now, expiresAt: now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files, evidence: [], sources: [], externalEvidence: [],
    dayPlan: { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('plan', now, zone), activityId: '', correction: '', requestedAt: now, maxActivities, datePolicy: 'auto', replacementMode: 'fixed' } };
  const model = scriptedModel(payload => answer(plan(payload, candidates(tomorrow(now)))));
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0, remainingInferences: 1, canRepair: true }, now, []);
  return { evaluation, run: () => recommendationStep({ AI_COMPLETION: model.complete }, prepared) };
}
test('a personal activity pushed past midnight on the last chance is dropped, not the plan', async t => {
  const h = lastChanceTomorrow(t, day => [personal('lectura', dayAt(day, zone, 22), dayAt(day, zone, 23, 30), 'Lee un capítulo'),
    personal('dibujo', dayAt(day, zone, 23), dayAt(day, zone, 23, 45), 'Dibuja un boceto')]);
  const result = await h.run();
  assert.deepEqual(result.decision.dayActivities.map(item => item.id), ['last-chance-lectura']);
  assert.equal(decisionProblem(result.decision, h.evaluation, 0, Date.now()), '');
});
test('five candidates on the last chance keep the first four instead of failing', async t => {
  const h = lastChanceTomorrow(t, day => [9, 11, 13, 15, 17].map(hour => personal('idea' + hour, dayAt(day, zone, hour), dayAt(day, zone, hour + 1), 'Dedica una hora a la idea ' + hour)));
  const result = await h.run();
  assert.equal(result.decision.dayActivities.length, 4);
  assert.equal(decisionProblem(result.decision, h.evaluation, 0, Date.now()), '');
});
test('a visit without a verified place on the last chance is dropped and the personal activities stay', async t => {
  const h = lastChanceTomorrow(t, day => [venue('mirador', ['document:USER.md'], dayAt(day, zone, 10), dayAt(day, zone, 11), 'el mirador'),
    personal('dibujo', dayAt(day, zone, 12), dayAt(day, zone, 13), 'Dibuja un boceto')]);
  const result = await h.run();
  assert.deepEqual(result.decision.dayActivities.map(item => item.id), ['last-chance-dibujo']);
  assert.deepEqual(result.decision.candidates.map(item => item.id), ['dibujo']);
});

test('a date review keeps the saved plan even if the model rewrites or omits an activity', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: FIXED });
  const now = Date.now(), date = tomorrow(now), when = hour => dayAt(date, zone, hour);
  const activities = [['boceto', 'Dibujar un boceto', 10], ['lectura', 'Leer un capítulo', 12], ['paseo', 'Caminar un rato', 16]].map(([id, title, hour]) => ({ id, title,
    action: title + ' con calma.', reason: '', icon: 'task', startAt: when(hour), endAt: when(hour + 1), source: 'agent', evidenceIds: [], opening: 'unknown', checkedAt: 0, attribution: '' }));
  const evaluation = { version: 'recommendation-evaluation/1', id: 'verify-saved', startedAt: now, expiresAt: now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files, evidence: [], sources: [], externalEvidence: [],
    dayPlan: { version: 'day-plan-request/2', operation: 'verify', plan: { ...newDayPlan('plan-guardado', now, zone), date, activities }, activityId: '', correction: '', requestedAt: now,
      maxActivities: 3, datePolicy: 'fixed', replacementMode: 'fixed' } };
  const model = scriptedModel(payload => answer({ ...decisionIdentity(payload), status: 'recommend', reason: 'Todo encaja.', headline: 'Tu plan', reviewStatus: 'compatible', targetDate: date,
    scheduleAdjustments: [], candidates: activities.slice(0, 2).map((item, index) => ({ id: item.id, title: index === 1 ? 'Otra lectura' : item.title, action: item.action, reason: 'Sin cambios en esta actividad.',
      icon: 'task', evidenceIds: ['document:USER.md'], validUntil: now + 600000, channel: 'app', startAt: item.startAt, endAt: item.endAt, openingHours: '', fixedTime: false })) }));
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0, remainingInferences: 1, canRepair: true }, now, ['web_search']);
  const result = await recommendationStep({ AI_COMPLETION: model.complete }, prepared);
  assert.deepEqual(result.decision.dayActivities, activities);
  assert.equal(dayResultProblem(evaluation.dayPlan, result.decision.dayActivities, now, date), '');
  assert.equal(decisionProblem(result.decision, evaluation, 0, now), '');
});

function repairable(t, first, retry, { remainingInferences = 6, names = ['places_search', 'web_search'] } = {}) {
  const now = Date.now();
  const evaluation = { version: 'recommendation-evaluation/1', id: 'repairable', startedAt: now, expiresAt: now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files, evidence: [{ id: 'location:1', kind: 'observation', origin: 'emulator', observedAt: now, validUntil: now + 3600000,
      text: JSON.stringify({ kind: 'approximate_location', latitude: 19.43, longitude: -99.13, accuracyM: 1200 }) }], sources: [], externalEvidence: [],
    dayPlan: { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('plan', now, zone), activityId: '', correction: '', requestedAt: now, maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' } };
  const model = scriptedModel((payload, index) => index === 0 ? first(payload) : retry(payload));
  const prepared = prepareRecommendationStep({ evaluation, messages: [], step: 0, remainingInferences, canRepair: true }, now, names);
  return { model, run: () => recommendationStep({ AI_COMPLETION: model.complete }, prepared) };
}
const day = () => tomorrow(Date.now());
test('a decide-only correction that answers with tool calls becomes a repair turn, not a 502', async t => {
  const h = repairable(t, payload => answer(plan(payload, [venue('mirador', ['document:USER.md'], dayAt(day(), zone, 10), dayAt(day(), zone, 11), 'el mirador')])),
    () => ({ tool_calls: [toolCall('search9', 'places_search', { locationEvidenceId: 'location:1', targetAt: dayAt(day(), zone, 10), category: 'leisure.park', name: '', radiusM: 3000, limit: 4 })] }));
  const result = await h.run();
  assert.equal(result.retry, true);
  assert.equal(result.receipt.providerCalls, 2);
});
test('with two inferences left a rejected tool request is corrected as a decision only', async t => {
  const h = repairable(t, () => ({ tool_calls: [toolCall('route9', 'route_estimate', { locationEvidenceId: 'location:1', placeIds: ['external:none:0'], mode: 'walk', targetAt: dayAt(day(), zone, 10) })] }),
    payload => finalStep(payload) ? answer(plan(payload, [personal('dibujo', dayAt(day(), zone, 12), dayAt(day(), zone, 13), 'Dibuja un boceto')]))
      : { tool_calls: [toolCall('search9', 'places_search', { locationEvidenceId: 'location:1', targetAt: dayAt(day(), zone, 10), category: 'leisure.park', name: '', radiusM: 3000, limit: 4 })] },
    { remainingInferences: 2 });
  const result = await h.run();
  assert.equal(h.model.calls[1].tool_choice, 'none');
  assert.equal(result.decision.dayActivities.length, 1);
});
test('a malformed candidate gets the corrective retry instead of an internal error', async t => {
  const h = repairable(t, payload => answer(plan(payload, [null])),
    payload => answer(plan(payload, [personal('dibujo', dayAt(day(), zone, 10), dayAt(day(), zone, 11), 'Dibuja un boceto'),
      personal('lectura', dayAt(day(), zone, 13), dayAt(day(), zone, 14), 'Lee un capítulo'), personal('paseo', dayAt(day(), zone, 17), dayAt(day(), zone, 18), 'Camina un rato')])));
  const result = await h.run();
  assert.equal(result.receipt.providerCalls, 2);
  assert.equal(result.decision.dayActivities.length, 3);
});

test('the provider accepts a full-size day plan with its correction and still bounds the request', () => {
  const payload = size => ({ messages: [{ role: 'system', content: 'Numa' }, { role: 'user', content: 'x'.repeat(size) }] });
  assert(MAX_CONVERSE_INPUT_BYTES >= DAY_PLAN_INPUT_BYTES + 8000 + 4000);
  assert.doesNotThrow(() => converseInput(payload(DAY_PLAN_INPUT_BYTES + 8000 + 3000)));
  assert.throws(() => converseInput(payload(MAX_CONVERSE_INPUT_BYTES)), /invalid_input/);
});

test('a fast transient provider failure is retried once with the step second call; quotas are not', async t => {
  const three = payload => answer(plan(payload, [personal('dibujo', dayAt(day(), zone, 10), dayAt(day(), zone, 11), 'Dibuja un boceto'),
    personal('lectura', dayAt(day(), zone, 13), dayAt(day(), zone, 14), 'Lee un capítulo'), personal('paseo', dayAt(day(), zone, 17), dayAt(day(), zone, 18), 'Camina un rato')]));
  const h = repairable(t, () => { throw new ApiError(502, 'provider_failed', 'No pude consultar la IA. Tus datos siguen en el reloj.'); }, three);
  const result = await h.run();
  assert.equal(result.receipt.providerCalls, 2);
  assert.equal(result.decision.dayActivities.length, 3);
  const quota = repairable(t, () => { throw new ApiError(429, 'daily_quota', 'Por hoy ya usaste tu asistencia con IA.'); }, three);
  await assert.rejects(quota.run(), /Por hoy/);
  assert.equal(quota.model.calls.length, 1);
});

