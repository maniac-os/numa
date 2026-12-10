// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { newDayPlan, dayCount, dayKey, emptyDayState, parseDayState, validDayPlan, dayNeedsPreparation,
  currentDayState, localDayPlan, updateDayPlan, dayResultProblem, shiftDayPlan, unverifiedDayPlan, validDayRequest, dayAt, dayDateOffset, dayPlanningDates, dayPlanHeading, dayActivityFloor, dayDiscardedList, dayActivitiesDetail } from '../src/dayplan/DayPlan.ts';
import { dayReviewPlaces, dayReviewHours, dayReviewDate, dayReviewReplacement } from '../src/dayplan/DayPlanReview.ts';
import { RecommendationEvaluator, evaluationLimits } from '../src/recommendation/RecommendationEvaluation.ts';
const zone = 'America/Mexico_City';
const at = (hour = 9, day = 12) => new Date(2026, 10, day, hour).getTime();
const plan = (hour = 9) => localDayPlan(newDayPlan('day-1', at(hour), Intl.DateTimeFormat().resolvedOptions().timeZone), at(hour), ['study']);
const request = (p, operation = 'generate', activityId = '') => ({ version: 'day-plan-request/1', operation, plan: p, activityId, correction: '', requestedAt: at(), maxActivities: 3 });

test('review separates venue hours from agenda, deduplicates places and never invents old or uncertain hours', () => {
  const p = plan(), venue = { name: 'Museo', address: '', latitude: 19.43, longitude: -99.13 };
  p.activities[0] = { ...p.activities[0], place: venue, opening: 'open', checkedAt: at(), openingHours: '09:00–19:30' };
  p.activities[1] = { ...p.activities[1], place: venue, opening: 'unknown', checkedAt: 0 };
  const before = JSON.stringify(p);
  assert.deepEqual(dayReviewPlaces(p), [p.activities[1]], 'the less certain repeated visit stays visible');
  assert.equal(dayReviewHours(p.activities[0]), '09:00–19:30');
  assert.equal(dayReviewHours(p.activities[1]), 'Horario no disponible');
  assert.equal(dayReviewHours({ ...p.activities[0], checkedAt: 0 }), '09:00–19:30', 'web display metadata is independent of automatic map verification');
  assert.equal(dayReviewHours({ ...p.activities[0], openingHours: undefined }), 'Horario no disponible');
  assert.equal(dayReviewHours({ ...p.activities[0], openingHours: undefined, place: { ...venue, closesAt: '19:30' } }), 'Hasta las 19:30', 'a plan without opening hours shows its stored closing time without inventing an opening');
  assert.equal(JSON.stringify(p), before, 'review cannot mutate the draft or schedule reminders');
  assert.equal(dayReviewDate({ ...p, date: '2026-11-14' }), 'sábado, 14 de noviembre');
  assert.equal(dayReviewReplacement(p, []), '');
  assert.match(dayReviewReplacement(p, [{ ...p, date: '2026-11-15' }]), /2026-11-15/);
});

test('published hours survive storage and unavailable checks, but are invalidated on a date change', () => {
  const p = plan(); p.activities[0].openingHours = '09:00–19:30';
  p.activities[0].place = { name: 'Museo', address: '', latitude: 19.43, longitude: -99.13, closesAt: '19:30' };
  const state = { ...emptyDayState(), draft: p };
  assert.equal(parseDayState(JSON.stringify(state)).draft.activities[0].openingHours, '09:00–19:30');
  assert.equal(shiftDayPlan(p, new Date(at(9, 13))).activities[0].openingHours, undefined);
  assert.equal(shiftDayPlan(p, new Date(at())).activities[0].openingHours, '09:00–19:30');
  assert.equal(shiftDayPlan(p, new Date(at(9, 13))).activities[0].place.closesAt, undefined);
  assert.equal(unverifiedDayPlan(p).activities[0].openingHours, '09:00–19:30');
  assert.equal(unverifiedDayPlan(p).activities[0].opening, 'unknown', 'displaying a published schedule does not claim a fresh opening check');
  for (const hours of ['', '<b>abierto</b>', 'a\nb', 'a'.repeat(161)]) {
    assert(!validDayPlan({ ...p, activities: [{ ...p.activities[0], openingHours: hours }] }));
  }
  assert(validDayPlan({ ...p, activities: [{ ...p.activities[0], openingHours: undefined }] }), 'a saved plan without opening hours is valid');
});
test('quantity follows local time, independently of history and sensors', () => {
  assert.equal(dayCount(Date.parse('2026-11-12T13:00:00Z'), zone), 3);
  assert.equal(dayCount(Date.parse('2026-11-12T20:00:00Z'), zone), 2);
  assert.equal(dayCount(Date.parse('2026-11-13T01:00:00Z'), zone), 1);
  for (const hour of [9, 15, 19]) {
    const p = plan(hour); assert(validDayPlan(p)); assert.equal(p.activities.length, hour < 14 ? 3 : hour < 19 ? 2 : 1);
    assert(p.activities.every(item => !item.place && item.opening === 'unknown'));
  }
});
test('the minimum number of activities follows the hours left in the target day', () => {
  const today = '2026-11-12', clock = (hour, minute = 0) => dayAt(today, zone, hour, minute);
  assert.equal(dayActivityFloor(clock(11), today, zone), 3);
  assert.equal(dayActivityFloor(clock(14), today, zone), 2);
  assert.equal(dayActivityFloor(clock(16, 45), today, zone), 2);
  assert.equal(dayActivityFloor(clock(17), today, zone), 1);
  assert.equal(dayActivityFloor(clock(22), today, zone), 1);
  // A later date counts from the 09:00 reference; the request ceiling still applies.
  assert.equal(dayActivityFloor(clock(22), '2026-11-13', zone), 3);
  assert.equal(dayActivityFloor(clock(11), today, zone, 2), 2);
});
test('regenerating carries the discarded titles, venues and times, bounded and only for today or later', () => {
  const now = dayAt('2026-11-12', zone, 11), p = localDayPlan(newDayPlan('d', now, zone), now, ['study'], {}, 0, '', false, true);
  p.activities = p.activities.map(item => ({ ...item, source: 'agent' }));
  p.activities[0] = { ...p.activities[0], place: { name: 'Café de prueba', address: '', latitude: 19.43, longitude: -99.13, fit: 'ok' } };
  const earlier = [{ title: 'Ayer', place: '', startAt: dayAt('2026-11-11', zone, 10), endAt: dayAt('2026-11-11', zone, 11) },
    { title: 'Museo', place: 'Museo de prueba', startAt: dayAt('2026-11-12', zone, 12), endAt: dayAt('2026-11-12', zone, 13) }];
  const list = dayDiscardedList(earlier, p, now, zone);
  assert.deepEqual(list.map(item => item.title), ['Museo', ...p.activities.map(item => item.title)]);
  assert.equal(list[1].place, 'Café de prueba'); assert.deepEqual(Object.keys(list[1]).sort(), ['endAt', 'place', 'startAt', 'title']);
  assert.equal(dayDiscardedList(list, p, now, zone).length, list.length, 'the same plan is not added twice');
  // The generic local fallback is not an idea the model proposed; repeated titles keep one entry.
  const local = { ...p, activities: p.activities.map(item => ({ ...item, source: 'local', title: 'Local ' + item.title })) };
  assert.equal(dayDiscardedList(list, local, now, zone).length, list.length);
  const moved = { ...p, activities: [{ ...p.activities[0], startAt: p.activities[0].startAt + 3600000, endAt: p.activities[0].endAt + 3600000 }] };
  const again = dayDiscardedList(list, moved, now, zone);
  assert.equal(again.length, list.length); assert.equal(again.at(-1).startAt, moved.activities[0].startAt, 'the most recent time is kept');
  const many = Array.from({ length: 30 }, (_, i) => ({ title: 'Idea ' + i, place: '', startAt: now + i * 60000, endAt: now + i * 60000 + 1 }));
  assert.equal(dayDiscardedList(many, null, now, zone).length, 24); assert.equal(dayDiscardedList(many, null, now, zone).at(-1).title, 'Idea 29');
  const request = { version: 'day-plan-request/2', operation: 'regenerate', plan: newDayPlan('n', now, zone), activityId: '', correction: '', requestedAt: now,
    maxActivities: 4, datePolicy: 'auto', replacementMode: 'fixed', discarded: list };
  assert(validDayRequest(request, now));
  assert(!validDayRequest({ ...request, operation: 'generate' }, now), 'only a regeneration discards');
  assert(!validDayRequest({ ...request, discarded: [{ ...list[0], extra: 1 }] }, now));
  assert(!validDayRequest({ ...request, discarded: many.concat(many) }, now));
});
test('reopening, accepted future plans and daily attempt markers do not repeat generation', () => {
  const state = emptyDayState(), now = at(), localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert(dayNeedsPreparation(state, now, localZone));
  state.attemptedDay = dayKey(now, localZone); assert(!dayNeedsPreparation(state, now, localZone));
  assert(dayNeedsPreparation(state, at(9, 13), localZone));
  state.plans = [{ ...shiftDayPlan(plan(), new Date(at(9, 13))), confirmed: true }];
  assert(!dayNeedsPreparation(state, at(9, 13), localZone));
});
test('local alternative changes just one activity; protected neighbors and its slot survive', () => {
  const p = plan(), next = localDayPlan(p, at(), [], {}, 1, p.activities[1].id);
  assert.deepEqual(next.activities[0], p.activities[0]); assert.deepEqual(next.activities[2], p.activities[2]);
  assert.notEqual(next.activities[1].title, p.activities[1].title);
  assert.equal(dayResultProblem(request(p, 'replace', p.activities[1].id), next.activities, at()), '');
  next.activities = structuredClone(next.activities); next.activities[0].title = 'Changed';
  assert.equal(dayResultProblem(request(p, 'replace', p.activities[1].id), next.activities, at()), 'day_protected');
});
test('invalid dates, overlaps, duplicates and verification mutations are rejected', () => {
  const p = plan(); assert(validDayPlan(p));
  assert(!validDayPlan({ ...p, activities: [...p.activities, p.activities[0]] }));
  assert.throws(() => updateDayPlan(p, [{ ...p.activities[0], endAt: p.activities[1].endAt }, ...p.activities.slice(1)]));
  const verify = request(p, 'verify'); const changed = structuredClone(p.activities); changed[0].title = 'Otra';
  assert.equal(dayResultProblem(verify, changed, at()), 'day_verification_mutation');
  assert(validDayRequest(verify, at()));
  assert(!validDayRequest({ ...verify, operation: 'execute' }, at()));
});
test('state roundtrip preserves pending correction and batch receipts; past plans leave current list', () => {
  const p = { ...plan(), correction: 'Quiero dibujar en vez de estudiar', correctionId: plan().activities[0].id };
  const state = { ...emptyDayState(), draft: p, plans: [{ ...p, confirmed: true }] };
  assert.deepEqual(parseDayState(JSON.stringify(state)), state);
  const next = currentDayState(state, at(9, 13), p.timeZone); assert.equal(next.draft, null); assert.equal(next.plans.length, 0);
  assert.throws(() => parseDayState(JSON.stringify({ ...state, plans: [p, p] })));
});
test('server corrections consume the same five real-inference budget in the shared native loop',async()=>{
  const now=Date.now(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone,morning=dayAt(dayDateOffset(dayKey(now,zone),1),zone,9);
  const p=localDayPlan(newDayPlan('bounded',morning,zone),morning,[]);p.activities=p.activities.slice(0,dayCount(now,zone));
  const evaluation={version:'recommendation-evaluation/1',id:'bounded-evaluation',startedAt:now,expiresAt:now+600000,acceptanceId:'acceptance',stateKey:'state',memoryRevision:0,
    timeZone:zone,files:{soulMd:'# Numa',userMd:'# Persona',memoryMd:'# Memoria'},evidence:[],sources:[],
    dayPlan:{version:'day-plan-request/1',operation:'generate',plan:p,activityId:'',correction:'',requestedAt:now,maxActivities:dayCount(now,zone)}};
  const remaining=[];const outcome=await new RecommendationEvaluator().evaluate(evaluation,{
    now:()=>now,authorized:()=>true,stateKey:()=>evaluation.stateKey,memoryRevision:()=>0,cancel(){},execute:async()=>'{"status":"read"}',
    step:async(_input,_messages,step,left)=>{remaining.push(left);if(left===1)return{message:{role:'assistant',content:'{}'},receipt:{providerCalls:1},decision:{
      version:'recommendation-decision/1',evaluationId:evaluation.id,memoryRevision:0,stateKey:'state',status:'recommend',reason:'Un plan breve.',reviewStatus:'unknown',dayActivities:p.activities,
      candidates:p.activities.map((item,index)=>({id:'item-'+index,title:item.title,action:item.action,reason:item.reason,icon:item.icon,channel:'app',evidenceIds:['document:USER.md'],validUntil:now+60000}))}};
      return{message:{role:'assistant',content:null,tool_calls:[{id:'read-'+step,type:'function',function:{name:'reminders_list',arguments:'{}'}}]},receipt:{providerCalls:2}};
    }
  });assert.equal(outcome.status,'validated');assert.equal(outcome.inferences,5);assert.deepEqual(remaining,[5,3,1]);
});
test('automatic dates and headings cross month, year and daylight-saving boundaries by local calendar',()=>{
  assert.equal(dayDateOffset('2026-12-31',1),'2027-01-01');assert.equal(dayDateOffset('2026-11-30',1),'2026-12-01');
  const zone='America/New_York',before=dayAt('2026-03-07',zone,9),after=dayAt('2026-03-08',zone,9);
  assert.equal((after-before)/3600000,23);
  const now=dayAt('2026-12-31','America/Mexico_City',22,28),p=newDayPlan('late',now,'America/Mexico_City');
  const req={...request(p),version:'day-plan-request/2',requestedAt:now,maxActivities:4,datePolicy:'auto',replacementMode:'fixed'};
  assert(validDayRequest(req,now));assert.deepEqual(dayPlanningDates(req),['2026-12-31','2027-01-01']);
  assert.equal(dayPlanHeading({...p,date:'2027-01-01'},now),'¿Planeamos para mañana?');
  assert.deepEqual(dayPlanningDates({...req,operation:'verify'}),[p.date]);
});
test('the version 2 native loop counts eight real provider calls including corrective retries',async()=>{
  const now=Date.now(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone,p=localDayPlan(newDayPlan('eight',now,zone),now,[],{},0,'',false,true);
  const input={version:'recommendation-evaluation/1',id:'eight-evaluation',startedAt:now,expiresAt:now+600000,acceptanceId:'acceptance',stateKey:'state',memoryRevision:0,
    timeZone:zone,files:{soulMd:'# Numa',userMd:'# Persona',memoryMd:'# Memoria'},evidence:[],sources:[],
    dayPlan:{version:'day-plan-request/2',operation:'generate',plan:newDayPlan('base',now,zone),activityId:'',correction:'',requestedAt:now,maxActivities:4,datePolicy:'auto',replacementMode:'fixed'}};
  assert.deepEqual(evaluationLimits(input),{inferences:8,tools:24,messages:32});
  const remaining=[];const outcome=await new RecommendationEvaluator().evaluate(input,{
    now:()=>now,authorized:()=>true,stateKey:()=>input.stateKey,memoryRevision:()=>0,cancel(){},execute:async()=>'\u007b"status":"read"}',
    step:async(_input,_messages,step,left)=>{
      remaining.push(left);
      if(left===2)return{message:{role:'assistant',content:'{}'},receipt:{providerCalls:2},decision:{version:'recommendation-decision/1',evaluationId:input.id,memoryRevision:0,stateKey:'state',
        status:'recommend',reason:'Un plan personal para la fecha elegida.',reviewStatus:'unknown',targetDate:p.date,scheduleAdjustments:[],dayActivities:p.activities,
        candidates:p.activities.map((item,index)=>({id:'item-'+index,title:item.title,action:item.action,reason:item.reason,icon:item.icon,channel:'app',evidenceIds:['document:USER.md'],validUntil:now+60000}))}};
      return{message:{role:'assistant',content:null,tool_calls:[{id:'read-'+step,type:'function',function:{name:'reminders_list',arguments:'{}'}}]},receipt:{providerCalls:2}};
    }
  });assert.equal(outcome.status,'validated');assert.equal(outcome.inferences,8);assert.deepEqual(remaining,[8,6,4,2]);
});

test('a day_activities rejection names the rule and the activity so the model can correct it', () => {
  const p = plan(), items = p.activities, zone = p.timeZone;
  assert.equal(dayActivitiesDetail(items, p.date, zone, 4), '');
  assert.equal(dayActivitiesDetail([], p.date, zone, 4), 'no quedó ninguna actividad');
  assert.match(dayActivitiesDetail([...items, ...items.map(item => ({ ...item, id: item.id + 'b' }))].slice(0, 5), p.date, zone, 4), /máximo es 4|actividad/);
  const overlap = [items[0], { ...items[1], startAt: items[0].endAt - 60000 }];
  assert.equal(dayActivitiesDetail(overlap, p.date, zone, 4), 'la actividad 2 empieza antes de que termine la 1');
  const longTitle = [{ ...items[0], title: 'x'.repeat(81) }];
  assert.equal(dayActivitiesDetail(longTitle, p.date, zone, 4), 'actividad 1: título vacío o de más de 80 caracteres');
  const badTravel = [{ ...items[0], travel: { from: 'a', mode: undefined, minutes: 5, allowanceMin: 15, approximateOrigin: true, checkedAt: 1 } }];
  assert.equal(dayActivitiesDetail(badTravel, p.date, zone, 4), 'actividad 1: traslado inválido');
  assert.equal(validDayPlan({ ...p, activities: overlap }), false, 'validation itself is unchanged');
});
