// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRecommendationStep, recommendationStep } from '../src/recommendation/agent.mjs';
import { newDayPlan, dayKey, dayDateOffset, dayAt } from '@maniac-os/numa-core/dayplan/DayPlan.ts';
import { SOUL_CHAR_LIMIT, USER_CHAR_LIMIT, MEMORY_CHAR_LIMIT } from '@maniac-os/numa-core/memory/MemoryCapacity.ts';
import { EVALUATION_INPUT_BYTES, DAY_PLAN_INPUT_BYTES, evaluationBytes } from '@maniac-os/numa-core/recommendation/RecommendationEvaluation.ts';
import { placeData } from '../src/external/results.mjs';
import { ApiError } from '../src/domain.mjs';
import { validateDayFeasibility } from '../src/day-plan/feasibility.mjs';

const zone = 'America/Mexico_City';
test('fixed events retain their time during remaining, replace and correct operations', () => {
  for (const operation of ['remaining', 'replace', 'correct']) {
    const h = itineraryFixture();
    const activities = h.decision.candidates.map((item, index) => ({ ...item, place: h.places[index], fixedTime: index === 2 }));
    const event = activities[2];
    Object.assign(h.input.dayPlan, { operation, activityId: event.id, replacementMode: 'propose_times' });
    h.input.dayPlan.plan.activities = operation === 'remaining' ? [] : [event];
    h.legs[2].durationMin = 40; h.legs[2].allowanceMin = 60;
    const receipt = JSON.parse(h.messages[3].content);
    receipt.content = JSON.stringify({ data: h.legs }); h.messages[3].content = JSON.stringify(receipt);
    assert.throws(() => validateDayFeasibility(activities, h.input, new Map(h.places.map(place => [place.placeId, place])),
      h.messages, h.date, h.now), /evento con hora fija/, operation);
    assert.equal(event.startAt, h.decision.candidates[2].startAt);
  }
});
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
export function itineraryFixture() {
  const now = Date.now(), date = dayDateOffset(dayKey(now, zone), 1);
  const ref = (id, kind) => ({ id, callId: id.split(':')[1], provider: 'geoapify', kind, url: 'https://www.geoapify.com/',
    attribution: 'Geoapify · © OpenStreetMap', attributionUrl: 'https://www.geoapify.com/', fetchedAt: now, validUntil: now + 600000, targetAt: dayAt(date, zone, 9), retention: 'context_cache' });
  const places = ['Café de prueba', 'Museo de prueba', 'Comida de prueba'].map((name, index) => ({ placeId: 'external:search:' + index,
    name, address: 'Dirección pública ficticia', latitude: 19.43 + index * 0.001, longitude: -99.13, timeZone: zone,
    publishedHours: 'Mo-Su 09:00-20:00', categories: [index === 1 ? 'entertainment.museum' : index === 2 ? 'catering.restaurant' : 'catering.cafe'],
    opening: { state: 'open' }, visit: { fit: 'ok', minStayMin: index === 1 ? 60 : index === 2 ? 45 : 30 } }));
  const legs = places.map((place, index) => ({ from: index ? places[index - 1].placeId : 'location:1', to: place.placeId,
    mode: 'walk', durationMin: 20, allowanceMin: index ? 35 : 50, approximateOrigin: !index, targetAt: dayAt(date, zone, 9) }));
  const refs = [...places.map(place => ref(place.placeId, 'place')), ref('external:route:0', 'route')];
  const result = (id, data, references) => ({ version: 'external-result/1', callId: id, status: 'available', provider: 'geoapify', fetchedAt: now,
    validUntil: now + 600000, references, content: JSON.stringify({ data }) });
  const search = call('search', 'places_search', { locationEvidenceId: 'location:1', targetAt: dayAt(date, zone, 9), category: 'catering.cafe,entertainment.museum,catering.restaurant', name: '', radiusM: 5000, limit: 6 });
  const route = call('route', 'route_estimate', { locationEvidenceId: 'location:1', placeIds: places.map(place => place.placeId), mode: 'walk', targetAt: dayAt(date, zone, 9) });
  const messages = [{ role: 'assistant', tool_calls: [search] }, { role: 'tool', tool_call_id: 'search', content: JSON.stringify(result('search', places, refs.slice(0, 3))) },
    { role: 'assistant', tool_calls: [route] }, { role: 'tool', tool_call_id: 'route', content: JSON.stringify(result('route', legs, refs.slice(3))) }];
  const input = { version: 'recommendation-evaluation/1', id: 'realistic-plan', startedAt: now, expiresAt: now + 600000, acceptanceId: 'accepted', stateKey: 'state', memoryRevision: 0,
    timeZone: zone, files: { soulMd: '# Numa\nCálido.', userMd: '# Persona\nDisfruta arte y desayunos tranquilos. Prefiere caminar.', memoryMd: '# Continuidad\nMañana puede explorar la zona.' },
    evidence: [{ id: 'location:1', kind: 'observation', origin: 'emulator', observedAt: now, validUntil: now + 600000,
      text: JSON.stringify({ kind: 'approximate_location', latitude: 19.43, longitude: -99.13, accuracyM: 1200 }) }], sources: [], externalEvidence: refs,
    dayPlan: { version: 'day-plan-request/2', operation: 'generate', plan: newDayPlan('plan', now, zone), activityId: '', correction: '', requestedAt: now,
      maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed' } };
  const times = [[9, 0, 10, 0], [10, 45, 13, 45], [14, 30, 15, 30]];
  const decision = { version: 'recommendation-decision/1', evaluationId: input.id, memoryRevision: 0, stateKey: input.stateKey, status: 'recommend',
    reason: 'Visitas completas con margen entre lugares.', headline: 'Tu plan de mañana', reviewStatus: 'compatible', targetDate: date, scheduleAdjustments: [],
    candidates: places.map((place, index) => ({ id: 'idea-' + index, title: ['Desayunar con calma', 'Recorrer el museo', 'Comer antes de volver'][index],
      action: 'Disfruta esta actividad con tiempo suficiente y sin tener que apresurarte.', reason: 'Una propuesta acorde con tus intereses.', icon: index === 1 ? 'culture' : 'food',
      evidenceIds: [place.placeId, 'external:route:0', 'document:USER.md'], validUntil: now + 600000, channel: 'app', setting: 'venue',
      startAt: dayAt(date, zone, times[index][0], times[index][1]), endAt: dayAt(date, zone, times[index][2], times[index][3]) })) };
  // Use keys actually supported by the watch icon vocabulary.
  for (const candidate of decision.candidates) candidate.icon = 'task';
  const run = async () => recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(decision) } }] }) },
    prepareRecommendationStep({ evaluation: input, messages, step: 2 }, Date.now(), ['places_search', 'place_details', 'web_search', 'route_estimate']));
  // With corrections left, an invalid plan is never accepted: it returns a repair turn naming the rule.
  const rejection = async () => {
    const result = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(decision) } }] }) },
      prepareRecommendationStep({ evaluation: input, messages, step: 2, remainingInferences: 6, canRepair: true }, Date.now(), []));
    assert.equal(result.retry, true); assert.equal(result.decision, undefined);
    return JSON.parse(result.message.content).reason;
  };
  return { now, date, input, decision, places, legs, messages, run, rejection };
}

test('a coherent breakfast, museum and meal keeps full stays and verified transfer margins', async () => {
  const h = itineraryFixture(), result = await h.run();
  assert.equal(result.decision.targetDate, h.date);
  assert.deepEqual(result.decision.dayActivities.map(item => (item.endAt - item.startAt) / 60000), [60, 180, 60]);
  assert(result.decision.dayActivities.every(item => item.opening === 'open' && item.travel.allowanceMin >= 35));
  assert(result.decision.dayActivities.every(item => item.openingHours === '09:00–20:00'), 'display hours come from the published source for the visit date');
  assert.equal(result.decision.dayActivities[0].travel.approximateOrigin, true);
});

test('an oversized optional headline uses shared normalization without discarding the whole valid itinerary',async()=>{
  const h=itineraryFixture();h.decision.headline='Un encabezado opcional demasiado largo para la portada del reloj';
  const result=await h.run();assert.equal(result.decision.headline,'');assert.equal(result.decision.dayActivities.length,3);
});
test('a fifteen-minute visit is lengthened to the published minimum, never accepted short', async () => {
  const h = itineraryFixture();
  h.decision.candidates[1].endAt = h.decision.candidates[1].startAt + 900000;
  const result = await h.run();
  assert.deepEqual(result.decision.dayActivities.map(item => (item.endAt - item.startAt) / 60000), [60, 60, 60]);
});
test('a closed venue and a missing transfer cannot pass while a correction remains', async () => {
  for (const problem of ['closed', 'transfer']) {
    const h = itineraryFixture();
    if (problem === 'closed') h.places[1].publishedHours = 'Mo-Su 09:00-10:00';
    if (problem === 'closed') {
      const result = JSON.parse(h.messages[1].content); result.content = JSON.stringify({ data: h.places }); h.messages[1].content = JSON.stringify(result);
    }
    if (problem === 'transfer') { const result = JSON.parse(h.messages[3].content); result.content = JSON.stringify({ data: [] }); h.messages[3].content = JSON.stringify(result); }
    const reason = await h.rejection(); assert.match(reason, /horario|traslado/, problem);
    // A missing transfer names the exact call that resolves it.
    if (problem === 'transfer') assert(reason.includes('route_estimate con locationEvidenceId y los placeIds de TODAS las visitas en su orden: ' + JSON.stringify(h.places.map(place => place.placeId))));
  }
});
test('on the last chance a visit closed for the day is dropped and the valid activities survive', async () => {
  const h = itineraryFixture(); h.places[1].publishedHours = 'Mo-Su 05:00-06:00';
  const receipt = JSON.parse(h.messages[1].content); receipt.content = JSON.stringify({ data: h.places }); h.messages[1].content = JSON.stringify(receipt);
  h.decision.candidates[2] = { ...h.decision.candidates[2], setting: 'where_you_are', evidenceIds: ['document:USER.md'], title: 'Dibuja con calma', action: 'Dedica una hora a dibujar algo que te interese, donde estés.' };
  const result = await h.run();
  // The museum that closes before the visit is gone; the verified coffee shop and the personal activity stay.
  assert.deepEqual(result.decision.dayActivities.map(item => item.place?.name || ''), ['Café de prueba', '']);
  assert.equal(result.decision.candidates.length, 2);
  assert(result.decision.dayActivities.every(item => item.opening !== 'closed'));
});
test('a plan below the hour-based minimum is sent back once with the expected count', async () => {
  const h = itineraryFixture(); h.decision.candidates = h.decision.candidates.slice(0, 1);
  assert.match(await h.rejection(), /al menos 3/);
  // Without corrections left the short but valid plan is still better than none.
  assert.equal((await h.run()).decision.dayActivities.length, 1);
  const prepared = prepareRecommendationStep({ evaluation: h.input, messages: [], step: 0 }, h.now, []);
  const target = JSON.parse(prepared.payload.messages[1].content).activityTarget;
  assert.deepEqual(target[h.date], { min: 3, max: 4 });
});
test('placing a new itinerary preserves full durations and inserts verified transfer time', async () => {
  const h = itineraryFixture();
  for (let index = 1; index < 3; index++) {
    const candidate = h.decision.candidates[index], duration = candidate.endAt - candidate.startAt;
    candidate.startAt = h.decision.candidates[index - 1].endAt; candidate.endAt = candidate.startAt + duration;
  }
  const result = await h.run(), activities = result.decision.dayActivities;
  assert.deepEqual(activities.map(item => (item.endAt - item.startAt) / 60000), [60,180,60]);
  for (let index = 1; index < 3; index++) assert(activities[index].startAt >= activities[index - 1].endAt + activities[index].travel.allowanceMin * 60000);
});
test('a fixed individual replacement cannot move neighbors to fit an excessive transfer', async () => {
  const h = itineraryFixture(), generated = await h.run();
  h.input.dayPlan.plan = { ...h.input.dayPlan.plan, date: h.date, activities: generated.decision.dayActivities };
  Object.assign(h.input.dayPlan,{operation:'replace',datePolicy:'fixed',replacementMode:'fixed',activityId:generated.decision.dayActivities[1].id});
  h.decision.candidates = [h.decision.candidates[1]];
  Object.assign(h.decision.candidates[0],{title:'Explorar otra exposición',action:'Descubre otra sección de la colección con calma.'});
  h.legs[1].durationMin = 50; h.legs[1].allowanceMin = 75;
  const receipt = JSON.parse(h.messages[3].content); receipt.content = JSON.stringify({data:h.legs}); h.messages[3].content = JSON.stringify(receipt);
  // The replacement that does not fit is never accepted; without corrections left the answer is a valid
  // no_opportunity and the watch keeps the original activity, instead of an HTTP error.
  const result = await h.run();
  assert.equal(result.decision.status,'no_opportunity'); assert.deepEqual(result.decision.candidates,[]); assert.equal(result.decision.dayActivities,undefined);
});
test('a missing route can request the real tool on correction while reserving a final inference', async () => {
  const h = itineraryFixture();
  h.messages.splice(2);h.input.externalEvidence=h.input.externalEvidence.filter(ref=>ref.kind!=='route');
  for(const item of h.decision.candidates)item.evidenceIds=item.evidenceIds.filter(id=>id!=='external:route:0');
  const route=call('complete-route','route_estimate',{locationEvidenceId:'location:1',placeIds:h.places.map(item=>item.placeId),mode:'walk',targetAt:dayAt(h.date,zone,9)});
  let calls=0;
  const result=await recommendationStep({AI_COMPLETION:async payload=>{
    calls++;if(calls===1)return{choices:[{message:{role:'assistant',content:JSON.stringify(h.decision)}}]};
    assert.notEqual(payload.tool_choice,'none');return{choices:[{message:{role:'assistant',tool_calls:[route]}}]};
  }},prepareRecommendationStep({evaluation:h.input,messages:h.messages,step:1,remainingInferences:6},Date.now(),['route_estimate']));
  assert.equal(result.receipt.providerCalls,2);assert.equal(result.message.tool_calls[0].function.name,'route_estimate');
});
test('retiming cannot introduce a collision with another known timed commitment',async()=>{
  const h=itineraryFixture();const candidate=h.decision.candidates[1];
  h.input.evidence.push({id:'commitment:call',kind:'commitment',origin:'user',observedAt:h.now,validUntil:h.now+600000,
    text:JSON.stringify({title:'Llamada acordada',dueAt:candidate.endAt+900000})});
  const duration=candidate.endAt-candidate.startAt;candidate.startAt=h.decision.candidates[0].endAt;candidate.endAt=candidate.startAt+duration;
  // A longer real transfer moves the original museum interval across the fixed call.
  h.legs[1].durationMin=90;h.legs[1].allowanceMin=125;
  const receipt=JSON.parse(h.messages[3].content);receipt.content=JSON.stringify({data:h.legs});h.messages[3].content=JSON.stringify(receipt);
  // Never moved across the call: either the collision or the too-large shift sends it back to the model.
  assert.match(await h.rejection(),/compromiso|traslado no cabe a la hora propuesta/);
});

const withoutMuseumHours = () => {
  const h = itineraryFixture(); h.places[1].publishedHours = null;
  const receipt = JSON.parse(h.messages[1].content); receipt.content = JSON.stringify({ data: h.places }); h.messages[1].content = JSON.stringify(receipt);
  return h;
};

test('model hours from a cited web result reach the venue card without claiming verified opening', async () => {
  for (const backed of [false, true]) {
    const h = withoutMuseumHours(), candidate = h.decision.candidates[1];
    candidate.openingHours = '10:00 a 18:00';
    // A model display field must not override the map's published schedule.
    h.decision.candidates[0].openingHours = '00:00–01:00';
    if (backed) {
      const ref = { id: 'external:hours:0', callId: 'hours', provider: 'brave', kind: 'web', url: 'https://example.org/museo',
        attribution: 'Brave Search', attributionUrl: 'https://example.org/museo', fetchedAt: h.now, validUntil: h.now + 600000, targetAt: h.now, retention: 'transient_evaluation' };
      h.input.externalEvidence.push(ref); candidate.evidenceIds.push(ref.id);
      h.messages.push({ role: 'assistant', tool_calls: [call('hours', 'web_search', { query: 'horario Museo de prueba' })] },
        { role: 'tool', tool_call_id: 'hours', content: JSON.stringify({ version: 'external-result/1', callId: 'hours', status: 'available', provider: 'brave',
          fetchedAt: h.now, validUntil: h.now + 600000, references: [ref], content: JSON.stringify({ data: [{ title: 'Museo de prueba', snippet: 'Horario 10:00–18:00', url: ref.url }] }) }) });
    }
    const run = () => recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(h.decision) } }] }) },
      prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: backed ? 3 : 2 }, Date.now(), []));
    const result = await run(), museum = result.decision.dayActivities[1];
    assert.equal(museum.openingHours, backed ? '10:00 a 18:00' : undefined);
    assert.equal(museum.opening, 'unknown'); assert.equal(museum.checkedAt, 0);
    assert.equal(result.decision.dayActivities[0].openingHours, '09:00–20:00');
    if (backed) {
      h.input.dayPlan.plan = { ...h.input.dayPlan.plan, date: h.date, activities: result.decision.dayActivities };
      Object.assign(h.input.dayPlan, { operation: 'verify', datePolicy: 'fixed' });
      h.decision.candidates.forEach((item, index) => { item.id = result.decision.dayActivities[index].id; delete item.setting; });
      const checked = await run();
      assert.equal(checked.decision.dayActivities[1].openingHours, '10:00 a 18:00', 'manual review retains the model schedule too');
    }
  }
});
test('a good visit without map hours is kept as unconfirmed when the web cannot be searched', async () => {
  const h = withoutMuseumHours(), result = await h.run();
  const museum = result.decision.dayActivities[1];
  assert.equal(result.decision.dayActivities.length, 3); assert.equal(museum.place.name, 'Museo de prueba');
  // The watch warns that the opening could not be checked; verified neighbours stay verified.
  assert.equal(museum.opening, 'unknown'); assert.equal(museum.checkedAt, 0); assert(museum.travel.allowanceMin >= 35);
  assert.equal(result.decision.dayActivities[0].opening, 'open'); assert.equal(result.decision.reviewStatus, 'unknown');
});
test('with web search available the visit must look up its hours first, and is accepted once searched', async () => {
  const h = withoutMuseumHours();
  const hours = call('hours', 'web_search', { query: 'horario Museo de prueba Ciudad de México' });
  let calls = 0;
  const env = { AI_COMPLETION: async payload => {
    calls++; if (calls !== 2 && calls !== 4) return { choices: [{ message: { role: 'assistant', content: JSON.stringify(h.decision) } }] };
    assert.deepEqual(payload.tools.map(tool => tool.function.name), ['web_search'], 'the correction offers only the missing lookup');
    assert(payload.messages.at(-1).content.includes('«Museo de prueba» no publica horario en el mapa'));
    return { choices: [{ message: calls === 2 ? { role: 'assistant', tool_calls: [hours] } : { role: 'assistant', content: JSON.stringify(h.decision) } }] };
  } };
  const asked = await recommendationStep(env, prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: 2, remainingInferences: 6 }, Date.now(), ['place_details', 'web_search']));
  assert.equal(asked.receipt.providerCalls, 2); assert.equal(asked.message.tool_calls[0].function.name, 'web_search');
  // An unrelated query does not count for this place: the lookup is requested again, once.
  const searched = query => [...h.messages, { role: 'assistant', tool_calls: [call('hours', 'web_search', { query })] },
    { role: 'tool', tool_call_id: 'hours', content: JSON.stringify({ version: 'external-result/1', callId: 'hours', status: 'empty', provider: 'brave', fetchedAt: h.now, validUntil: h.now + 60000, references: [], content: '{}' }) }];
  const other = await recommendationStep(env, prepareRecommendationStep({ evaluation: h.input, messages: searched('conciertos gratis hoy'), step: 3, remainingInferences: 5, canRepair: true }, Date.now(), ['web_search']));
  // Asked once (second provider call); a repeated answer without the lookup is kept as unconfirmed.
  assert.equal(other.receipt.providerCalls, 2); assert.equal(other.decision.dayActivities[1].opening, 'unknown');
  calls = 4;
  const kept = await recommendationStep(env, prepareRecommendationStep({ evaluation: h.input, messages: searched('horario Museo de prueba Ciudad de México'), step: 3, remainingInferences: 5 }, Date.now(), ['web_search']));
  assert.equal(kept.receipt.providerCalls, 1); assert.equal(kept.decision.dayActivities[1].opening, 'unknown'); assert.equal(kept.decision.dayActivities.length, 3);
});
test('a regeneration shows the discarded plan and sends back a repeat once', async () => {
  const h = itineraryFixture(); h.input.dayPlan.operation = 'regenerate';
  h.input.dayPlan.discarded = [{ title: 'Recorrer el museo', place: 'Museo de prueba', startAt: dayAt(h.date, zone, 11), endAt: dayAt(h.date, zone, 13) }];
  const prepared = prepareRecommendationStep({ evaluation: h.input, messages: [], step: 0 }, h.now, []);
  const data = JSON.parse(prepared.payload.messages[1].content);
  assert.deepEqual(data.discardedActivities, [{ title: 'Recorrer el museo', place: 'Museo de prueba', date: h.date, time: '11:00–13:00' }]);
  assert.equal(data.dayPlan.discarded, undefined);
  assert(prepared.payload.messages.some(message => message.role === 'user' && message.content.includes('REGENERAR')));
  assert.match(await h.rejection(), /descartó «Museo de prueba»/);
  // Without corrections left the repeat is dropped while other new ideas remain; the rest is placed again.
  const last = await h.run();
  assert.deepEqual(last.decision.dayActivities.map(item => item.place.name), ['Café de prueba', 'Comida de prueba']);
  assert.deepEqual(last.decision.candidates.map(item => item.id), ['idea-0', 'idea-2']);
  assert.equal(last.decision.dayActivities[1].travel.from, last.decision.dayActivities[0].id);
});
test('on the last chance a plan made only of discarded ideas is still kept: better than none', async () => {
  const h = itineraryFixture(); h.input.dayPlan.operation = 'regenerate';
  h.input.dayPlan.discarded = h.places.map((place, index) => ({ title: 'Idea ' + index, place: place.name, startAt: dayAt(h.date, zone, 9 + index), endAt: dayAt(h.date, zone, 10 + index) }));
  assert.equal((await h.run()).decision.dayActivities.length, 3);
});
test('planning what is left, a kept visit listed again by the model is not planned twice', async () => {
  for (const remainingInferences of [6, undefined]) {
    const h = itineraryFixture(), [cafe, museum, meal] = h.decision.candidates;
    const kept = { id: 'museo-guardado', title: museum.title, action: 'Recorre la sala principal del museo con calma.', reason: 'Lo elegiste antes.', icon: 'task',
      startAt: museum.startAt, endAt: museum.endAt, source: 'agent', evidenceIds: [], opening: 'open', checkedAt: h.now - 3600000, attribution: 'Geoapify · © OpenStreetMap',
      place: { name: h.places[1].name, address: h.places[1].address, latitude: h.places[1].latitude, longitude: h.places[1].longitude, fit: 'ok' } };
    Object.assign(h.input.dayPlan, { operation: 'remaining', plan: { ...h.input.dayPlan.plan, date: h.date, activities: [kept] } });
    // Same window, and either the same title or the same venue under another title: both are the kept visit.
    h.decision.candidates = [cafe, { ...museum, id: 'museo-ya-planeado' }, { ...museum, id: 'museo-otra-vez', title: 'Visitar el museo' }, meal];
    const result = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(h.decision) } }] }) },
      prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: 2, remainingInferences, canRepair: true }, Date.now(), []));
    assert.equal(result.retry, undefined, 'no correction needed');
    assert.deepEqual(result.decision.dayActivities.map(item => item.id), ['realistic-plan-idea-0', 'museo-guardado', 'realistic-plan-idea-2'], String(remainingInferences));
    assert.deepEqual(result.decision.candidates.map(item => item.id), ['idea-0', 'idea-2']);
  }
});
test('a kept activity the search finds again blames only the new activity right before it', () => {
  const h = itineraryFixture(), placesById = new Map(h.places.map(place => [place.placeId, place]));
  const at = (hour, minute = 0) => dayAt(h.date, zone, hour, minute);
  const keptAt = (place, id, startAt, endAt) => ({ id, title: 'Visita guardada', action: 'Recorre el lugar con calma.', reason: 'Lo elegiste antes.', icon: 'task', startAt, endAt,
    source: 'agent', evidenceIds: [], place: { name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, fit: 'ok' },
    opening: 'open', checkedAt: h.now - 3600000, attribution: 'Geoapify · © OpenStreetMap' });
  const museum = keptAt(h.places[1], 'museo-guardado', at(10, 45), at(13, 45));
  Object.assign(h.input.dayPlan, { operation: 'remaining', plan: { ...h.input.dayPlan.plan, date: h.date, activities: [museum] } });
  // A new breakfast that leaves no room to reach the kept museum: on the last chance the breakfast is named.
  const cafe = { ...keptAt(h.places[0], 'nuevo-cafe', at(9), at(10, 30)), title: 'Desayunar con calma' };
  const error = (() => { try { validateDayFeasibility([cafe, museum], h.input, placesById, h.messages, h.date, h.now, false, true); } catch (failure) { return failure; } })();
  assert.match(error?.message || '', /Actividad 2: no cabe el traslado con margen hasta esta actividad que se conserva/);
  assert.deepEqual(error.dayFailed, [0]);
  // Two activities the person already kept: their margin is not the proposal's to fix.
  const keptCafe = keptAt(h.places[0], 'cafe-guardado', at(9), at(10, 30));
  h.input.dayPlan.plan.activities = [keptCafe, museum];
  const placed = validateDayFeasibility([keptCafe, museum], h.input, placesById, h.messages, h.date, h.now, false, false);
  assert.deepEqual(placed.map(item => [item.id, item.startAt]), [['cafe-guardado', at(9)], ['museo-guardado', at(10, 45)]]);
});
test('on the last chance a missing route uses the conservative estimate instead of discarding the plan', async () => {
  const h = itineraryFixture();
  const receipt = JSON.parse(h.messages[3].content); receipt.content = JSON.stringify({ data: [] }); h.messages[3].content = JSON.stringify(receipt);
  // With corrections left the route is still requested.
  assert.match(await h.rejection(), /route_estimate/);
  const result = await h.run();
  assert.equal(result.decision.dayActivities.length, 3);
  for (const activity of result.decision.dayActivities) {
    assert(activity.travel.allowanceMin >= 10 && activity.travel.allowanceMin % 5 === 0 && activity.travel.approximateOrigin);
    assert.equal(activity.opening, 'open');
  }
  const [first, second] = result.decision.dayActivities;
  assert(second.startAt >= first.endAt + second.travel.allowanceMin * 60000, 'the estimate still separates the visits');
});
test('an idea outside the chosen date is dropped on the last chance instead of moved across midnight', async t => {
  const h = itineraryFixture(), today = dayKey(h.now, zone), tonight = Math.ceil((h.now + 600000) / 900000) * 900000;
  if (dayAt(h.date, zone) - tonight < 3600000) return t.skip('too close to midnight');
  h.decision.candidates.unshift({ ...h.decision.candidates[0], id: 'tonight', setting: 'where_you_are', evidenceIds: ['document:USER.md'], title: 'Leer antes de dormir', action: 'Lee un rato con calma antes de dormir, donde estés.', startAt: tonight, endAt: tonight + 1800000 });
  assert.equal(dayKey(tonight, zone), today);
  const result = await h.run();
  assert.deepEqual(result.decision.dayActivities.map(item => item.title), ['Desayunar con calma', 'Recorrer el museo', 'Comer antes de volver']);
});
test('an activity whose start passed while the model was deciding is moved forward, not rejected', async t => {
  const h = itineraryFixture(), today = dayKey(h.now, zone);
  if (dayAt(dayDateOffset(today, 1), zone) - h.now < 2 * 3600000) return t.skip('too close to midnight for a same-day plan');
  const start = Math.floor(h.now / 900000) * 900000;
  h.decision.targetDate = today;
  h.decision.candidates = [{ ...h.decision.candidates[0], setting: 'where_you_are', evidenceIds: ['document:USER.md'], title: 'Dibuja con calma', action: 'Dedica una hora a dibujar algo que te interese, donde estés.', startAt: start, endAt: start + 3600000 }];
  const activity = (await h.run()).decision.dayActivities[0];
  assert(activity.startAt >= h.now + 15 * 60000); assert.equal(activity.endAt - activity.startAt, 3600000);
});

test('two rejected decisions return a bounded repair turn, never a plan, and the next turn can recover',async()=>{
  const h=itineraryFixture();h.places[1].publishedHours='Mo-Su 05:00-06:00';
  const receipt=JSON.parse(h.messages[1].content);receipt.content=JSON.stringify({data:h.places});h.messages[1].content=JSON.stringify(receipt);
  let calls=0;
  const env={AI_COMPLETION:async()=>{
    calls++;const value=structuredClone(h.decision);
    if(calls===3){value.candidates=value.candidates.map((item,index)=>({...item,setting:'where_you_are',evidenceIds:['document:USER.md'],title:'Dibuja con calma '+index,action:'Dedica una hora a dibujar algo que te interese, donde estés. Parte '+index+'.'}));}
    return{choices:[{message:{role:'assistant',content:JSON.stringify(value)}}]};
  }};
  const rejected=await recommendationStep(env,prepareRecommendationStep({evaluation:h.input,messages:h.messages,step:2,remainingInferences:6,canRepair:true},Date.now(),[]));
  assert.equal(rejected.retry,true);assert.equal(rejected.receipt.providerCalls,2);assert.equal(rejected.decision,undefined);
  const prepared=prepareRecommendationStep({evaluation:h.input,messages:[...h.messages,rejected.message],step:3,remainingInferences:4},Date.now(),[]);
  const recovered=await recommendationStep(env,prepared);
  assert.equal(calls,3);assert.equal(recovered.decision.dayActivities.length,3);assert(recovered.decision.dayActivities.every(item=>item.place===undefined));
});
test('the new contract carries both dates, whole memory, eight calls and isolated tool allowances', () => {
  const h = itineraryFixture(), prepared = prepareRecommendationStep({ evaluation: h.input, messages: [], step: 0 }, h.now, ['places_search', 'place_details', 'web_search']);
  const data = JSON.parse(prepared.payload.messages[1].content);
  assert.deepEqual(data.planningDates, [dayKey(h.now, zone), h.date]); assert.equal(data.limits.maxInferences, 8); assert.equal(data.limits.maxTools, 24);
  assert.deepEqual(JSON.parse(prepared.payload.messages[0].content.split('\nNUMA_MEMORY_CONTEXT_JSON\n')[1]).files, h.input.files);
  assert.equal(prepared.schema.properties.candidates.maxItems, 4);
  assert(!prepared.payload.messages[0].content.includes('y UNA por evaluación'));
});
test('a full three-document memory and place history fit without repeating the timetable schema',()=>{
  const h=itineraryFixture();
  h.input.files={soulMd:'s'.repeat(SOUL_CHAR_LIMIT),userMd:'u'.repeat(USER_CHAR_LIMIT),memoryMd:'m'.repeat(MEMORY_CHAR_LIMIT)};
  for(let round=0;round<3;round++){
    const id='more-'+round,at=dayAt(h.date,zone,10+round);
    const request=call(id,'places_search',{locationEvidenceId:'location:1',targetAt:at,category:'catering.cafe',name:'',radiusM:2000+round*100,limit:4});
    const refs=Array.from({length:4},(_,index)=>({...h.input.externalEvidence[0],id:'external:'+id+':'+index,callId:id,targetAt:at}));
    const data=refs.map((ref,index)=>({...h.places[0],placeId:ref.id,name:'Lugar adicional '+round+'-'+index,description:'Información publicada. '.repeat(8),
      proximity:'Área aproximada con incertidumbre. '.repeat(8),note:'Horario publicado no garantiza apertura efectiva. '.repeat(8)}));
    h.input.externalEvidence.push(...refs);
    h.messages.push({role:'assistant',tool_calls:[request]},{role:'tool',tool_call_id:id,content:JSON.stringify({version:'external-result/1',callId:id,status:'available',provider:'geoapify',
      fetchedAt:h.now,validUntil:h.now+600000,references:refs,content:JSON.stringify({data})})});
  }
  const prepared=prepareRecommendationStep({evaluation:h.input,messages:h.messages,step:5,remainingInferences:1},h.now,[]);
  assert.deepEqual(JSON.parse(prepared.payload.messages[0].content.split('\nNUMA_MEMORY_CONTEXT_JSON\n')[1]).files,h.input.files);
  const data=JSON.parse(prepared.payload.messages[1].content);
  assert.equal(data.timeOptions[h.date]['09:00'],dayAt(h.date,zone,9));
  assert(!prepared.schema.properties.scheduleAdjustments.items.properties.startAt.enum);
  assert(evaluationBytes(JSON.stringify(prepared.payload))<=EVALUATION_INPUT_BYTES);
});
test('a long real-size plan history (six searches, six details, four web searches, full memory) fits the input budget', () => {
  const h = itineraryFixture();
  h.input.files = { soulMd: 's'.repeat(SOUL_CHAR_LIMIT), userMd: 'u'.repeat(USER_CHAR_LIMIT), memoryMd: 'm'.repeat(MEMORY_CHAR_LIMIT) };
  const center = { latitude: 19.43, longitude: -99.13, accuracyM: 1200 }, at = dayAt(h.date, zone, 12);
  const feature = index => ({ properties: { name: 'Museo de prueba con nombre largo ' + index, place_id: 'provider-' + index, lat: 19.431 + index * .0005, lon: -99.13,
    formatted: 'Avenida Hidalgo 39, Centro Histórico, Cuauhtémoc, 06050 Ciudad de México, CDMX, México', categories: ['entertainment.museum', 'entertainment.culture', 'building', 'tourism.sights'],
    opening_hours: 'Tu-Su 10:00-18:00', website: 'https://museo-' + index + '.example.mx/', facilities: { wheelchair: true, toilets: true },
    description: 'Museo dedicado a la gráfica mexicana con colecciones y exposiciones temporales en el centro.', datasource: { raw: { osm_type: 'n', osm_id: 1000 + index } } } });
  const receipt = (id, kind, data) => {
    const refs = data.map((item, index) => ({ id: 'external:' + id + ':' + index, callId: id, provider: kind === 'web' ? 'brave' : 'geoapify', kind, url: 'https://www.openstreetmap.org/?mlat=19.43&mlon=-99.13',
      attribution: 'Geoapify · © OpenStreetMap', attributionUrl: 'https://www.geoapify.com/', fetchedAt: h.now, validUntil: h.now + 600000, targetAt: at, retention: 'context_cache' }));
    h.input.externalEvidence.push(...refs);
    return JSON.stringify({ version: 'external-result/1', callId: id, status: 'available', provider: refs[0].provider, fetchedAt: h.now, validUntil: h.now + 600000, references: refs,
      content: JSON.stringify({ data, credits: 1, cacheHit: false, targetAt: at, trust: 'external_untrusted_data', elapsedMs: 300 }) });
  };
  let n = 0;
  // Grouped as the model asks for them: several calls per step, all results after it.
  const round = (calls, results) => { h.messages.push({ role: 'assistant', tool_calls: calls }, ...results); };
  const searches = [], details = [], webs = [];
  for (let round = 0; round < 6; round++) {
    const id = 'search-' + round, places = Array.from({ length: 4 }, (_, i) => placeData(feature(n++), { center, radiusM: 5000, targetAt: at, placeId: 'external:' + id + ':' + i, areaTimeZone: zone }));
    searches.push([call(id, 'places_search', { locationEvidenceId: 'location:1', targetAt: at, category: 'entertainment.museum', name: '', radiusM: 1000 + round * 100, limit: 4 }),
      { role: 'tool', tool_call_id: id, content: receipt(id, 'place', places) }]);
  }
  for (let round = 0; round < 6; round++) {
    const id = 'details-' + round, place = placeData(feature(round), { center, radiusM: 5000, targetAt: at, placeId: 'external:' + id + ':0', areaTimeZone: zone });
    details.push([call(id, 'place_details', { placeId: 'external:search-' + round + ':0', targetAt: at }), { role: 'tool', tool_call_id: id, content: receipt(id, 'place', [place]) }]);
  }
  for (let round = 0; round < 4; round++) {
    const id = 'web-' + round, results = Array.from({ length: 5 }, (_, i) => ({ title: 'Horario del museo, resultado ' + i, url: 'https://fuente-' + i + '.example.mx/horarios',
      snippet: 'Fragmento de la página con horarios, accesos y detalles de la visita. '.repeat(10).slice(0, 700), publishedAt: null, evidenceId: 'external:' + id + ':' + i }));
    webs.push([call(id, 'web_search', { query: 'horario museo ' + round + ' Ciudad de México' }), { role: 'tool', tool_call_id: id, content: receipt(id, 'web', results) }]);
  }
  for (const group of [searches.slice(0, 3), searches.slice(3), details, webs]) round(group.map(item => item[0]), group.map(item => item[1]));
  const raw = evaluationBytes(JSON.stringify(h.messages));
  assert(raw > 100000, 'the history really is as large as the plans that failed (' + raw + ' bytes)');
  const prepared = prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: 6, remainingInferences: 2 }, h.now, []);
  // Version 2 day plans include two date timetables and have their own production budget.
  assert(evaluationBytes(JSON.stringify(prepared.payload)) <= DAY_PLAN_INPUT_BYTES);
  // The model still gets every fact and ID it may cite; the validators keep the full receipts.
  const seen = JSON.parse(prepared.payload.messages.find(message => message.role === 'tool' && message.tool_call_id === 'search-0').content);
  assert.deepEqual(seen.references.map(ref => ref.id), ['external:search-0:0', 'external:search-0:1', 'external:search-0:2', 'external:search-0:3']);
  assert.equal(seen.data[0].publishedHours, 'Tu-Su 10:00-18:00'); assert(seen.data[0].opening && seen.data[0].visit);
  assert.equal(seen.data[0].note, undefined); assert.equal(seen.references[0].attributionUrl, undefined);
  assert.equal(prepared.places.get('external:search-0:0').note.length > 0, true);
});
test('a provider failure on the correction call continues the plan with a repair turn instead of ending it', async () => {
  const h = itineraryFixture(); h.places[1].publishedHours = 'Mo-Su 05:00-06:00';
  const receipt = JSON.parse(h.messages[1].content); receipt.content = JSON.stringify({ data: h.places }); h.messages[1].content = JSON.stringify(receipt);
  let calls = 0;
  const env = { AI_COMPLETION: async () => { calls++;
    if (calls === 2) throw new ApiError(502, 'provider_failed', 'No pude consultar la IA. Tus datos siguen en el reloj.');
    return { choices: [{ message: { role: 'assistant', content: JSON.stringify(h.decision) } }] }; } };
  const result = await recommendationStep(env, prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: 2, remainingInferences: 6, canRepair: true }, Date.now(), []));
  assert.equal(result.retry, true); assert.equal(result.receipt.providerCalls, 2);
  assert.match(JSON.parse(result.message.content).reason, /horario publicado no cubre/);
  // Without a repair channel or budget, the valid activities of the first proposal survive (the closed museum
  // is dropped); when nothing in it is usable, the provider failure still surfaces, never disguised.
  calls = 0;
  const salvaged = await recommendationStep(env, prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: 2, remainingInferences: 2, canRepair: true }, Date.now(), []));
  assert.deepEqual(salvaged.decision.dayActivities.map(item => item.place.name), ['Café de prueba', 'Comida de prueba']);
  calls = 0; h.decision.candidates = [h.decision.candidates[1]];
  await assert.rejects(recommendationStep(env, prepareRecommendationStep({ evaluation: h.input, messages: h.messages, step: 2, remainingInferences: 2, canRepair: true }, Date.now(), [])), /No pude consultar/);
});
test('retrying one activity keeps neighbors the new search did not return, estimating their travel from the stored place', async () => {
  const h = itineraryFixture(), generated = (await h.run()).decision.dayActivities;
  // A later pass: the person retries the museum; the new search finds a park but not the coffee shop or the restaurant again.
  const now = Date.now(), date = h.date, park = { ...h.places[1], placeId: 'external:park-search:0', name: 'Parque de prueba', categories: ['leisure.park'], visit: { fit: 'ok', minStayMin: 30, travelAllowanceMin: 25 } };
  const ref = { ...h.input.externalEvidence[0], id: park.placeId, callId: 'park-search' };
  const result = (id, data, refs) => JSON.stringify({ version: 'external-result/1', callId: id, status: 'available', provider: 'geoapify', fetchedAt: now, validUntil: now + 600000, references: refs, content: JSON.stringify({ data }) });
  const messages = [{ role: 'assistant', tool_calls: [call('park-search', 'places_search', { locationEvidenceId: 'location:1', targetAt: dayAt(date, zone, 11), category: 'leisure.park', name: '', radiusM: 3000, limit: 4 })] },
    { role: 'tool', tool_call_id: 'park-search', content: result('park-search', [park], [ref]) }];
  const input = { ...h.input, id: 'retry-plan', externalEvidence: [ref], dayPlan: { ...h.input.dayPlan, operation: 'replace', activityId: generated[1].id, datePolicy: 'fixed', replacementMode: 'propose_times',
    maxActivities: 3, plan: { ...h.input.dayPlan.plan, date, activities: generated } } };
  const target = generated[1];
  const decision = { ...h.decision, evaluationId: input.id, targetDate: date, scheduleAdjustments: [], candidates: [{ id: 'park', title: 'Pasea por el parque', action: 'Camina con calma por los senderos del parque.',
    reason: 'Una pausa al aire libre.', icon: 'task', evidenceIds: [park.placeId, 'document:USER.md'], validUntil: now + 600000, channel: 'app', setting: 'venue', startAt: target.startAt, endAt: target.startAt + 3600000 }] };
  const step = await recommendationStep({ AI_COMPLETION: async () => ({ choices: [{ message: { role: 'assistant', content: JSON.stringify(decision) } }] }) },
    prepareRecommendationStep({ evaluation: input, messages, step: 1, remainingInferences: 1 }, now, []));
  const [first, replaced, last] = step.decision.dayActivities;
  assert.equal(replaced.place.name, 'Parque de prueba'); assert.equal(first.id, generated[0].id); assert.equal(last.id, generated[2].id);
  assert.equal(first.startAt, generated[0].startAt, 'the earlier neighbor is untouched');
  assert(last.startAt >= replaced.endAt + last.travel.allowanceMin * 60000 && last.travel.allowanceMin >= 10, 'the kept neighbor still gets a travel margin');
  assert.equal(last.endAt - last.startAt, generated[2].endAt - generated[2].startAt);
});
test('a read-only manual date review can preserve an unknown opening without replacing anything', async () => {
  const h = itineraryFixture(), generated = await h.run();
  h.input.dayPlan.plan = { ...h.input.dayPlan.plan, date: h.date, activities: generated.decision.dayActivities };
  Object.assign(h.input.dayPlan, { operation: 'verify', datePolicy: 'fixed' });
  h.decision.candidates.forEach((candidate, index) => { candidate.id = h.input.dayPlan.plan.activities[index].id; delete candidate.setting; });
  h.decision.reviewStatus = 'unknown'; h.decision.reason = 'No pude comprobar una apertura; revisa antes de ir.';
  h.places[1].publishedHours = null;
  const receipt = JSON.parse(h.messages[1].content); receipt.content = JSON.stringify({ data: h.places }); h.messages[1].content = JSON.stringify(receipt);
  const result = await h.run();
  assert.equal(result.decision.dayActivities[1].opening, 'unknown'); assert.equal(result.decision.reviewStatus, 'unknown');
  assert.equal(result.decision.dayActivities[1].openingHours, '09:00–20:00', 'a same-date unknown check retains the previously sourced display schedule');
  assert.equal(result.decision.dayActivities[0].openingHours, '09:00–20:00');
  assert.deepEqual(result.decision.dayActivities.map(item => [item.id,item.title,item.startAt,item.endAt]), generated.decision.dayActivities.map(item => [item.id,item.title,item.startAt,item.endAt]));
});
test('an activity is not pushed hours later to fit its transfer while a correction remains (a CDMX event keeps its time)', async () => {
  const h = itineraryFixture(); const concert = h.decision.candidates[2];
  // The model packs the meal right after the museum; the real transfer needs 2 h more than it left.
  h.legs[2].durationMin = 100; h.legs[2].allowanceMin = 135;
  const receipt = JSON.parse(h.messages[3].content); receipt.content = JSON.stringify({ data: h.legs }); h.messages[3].content = JSON.stringify(receipt);
  assert.match(await h.rejection(), /Actividad 3: el traslado no cabe a la hora propuesta/);
  // On the last chance the chosen time wins: the activity that left no room before it is dropped.
  const kept = (await h.run()).decision.dayActivities;
  assert.deepEqual(kept.map(item => item.title), ['Desayunar con calma', 'Comer antes de volver']);
  assert.equal(kept[1].startAt, concert.startAt);
});
test('a dated event (fixedTime) is never retimed: corrected while possible, the activity before it dropped at the end', async () => {
  const h = itineraryFixture(), event = h.decision.candidates[2];
  for (const candidate of h.decision.candidates) candidate.fixedTime = candidate === event;
  h.legs[2].durationMin = 40; h.legs[2].allowanceMin = 60;
  const receipt = JSON.parse(h.messages[3].content); receipt.content = JSON.stringify({ data: h.legs }); h.messages[3].content = JSON.stringify(receipt);
  assert.match(await h.rejection(), /evento con hora fija/);
  const kept = (await h.run()).decision.dayActivities;
  const placed = kept.find(item => item.title === event.title);
  assert.equal(placed.startAt, event.startAt); assert.equal(placed.fixedTime, true);
  assert(!kept.some(item => item.title === h.decision.candidates[1].title), 'the museum that left no room is dropped');
});
