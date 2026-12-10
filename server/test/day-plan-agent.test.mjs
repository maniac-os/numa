// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRecommendationStep, recommendationStep, recommendationTranscript } from '../src/recommendation/agent.mjs';
import { dayOpening } from '../src/day-plan/agent.mjs';
import { newDayPlan, localDayPlan, dayAt, dayKey, dayDateOffset, dayCount } from '@maniac-os/numa-core/dayplan/DayPlan.ts';
const zone = 'America/Mexico_City';
function fixture(operation = 'generate') {
  const now = Date.now(), morning = dayAt(dayDateOffset(dayKey(now,zone),1),zone,9);
  const plan = localDayPlan(newDayPlan('plan-test',morning,zone),morning,[]);
  plan.activities = plan.activities.slice(0,dayCount(now,zone));
  const evaluation = { version:'recommendation-evaluation/1',id:'day-evaluation',startedAt:now,expiresAt:now+600000,acceptanceId:'acceptance-1',stateKey:'day-state',memoryRevision:2,
    files:{soulMd:'# Numa\nDirecto y amable.',userMd:'# Persona\nDisfruta dibujar y leer.',memoryMd:'# Continuidad\nQuiere terminar un boceto.'},timeZone:zone,evidence:[],sources:[],
    dayPlan:{version:'day-plan-request/1',operation,plan,activityId:plan.activities[0].id,correction:'',requestedAt:now,maxActivities:4} };
  // Four is an exception allowed only on a morning request; ordinary cases use three.
  evaluation.dayPlan.maxActivities = Math.max(1,plan.activities.length);
  const candidates=plan.activities.map((item,index)=>({id:operation==='verify'?item.id:'idea-'+index,title:item.title,action:item.action,reason:item.reason,icon:item.icon,
    evidenceIds:['document:USER.md'],validUntil:now+300000,channel:'app',startAt:item.startAt,endAt:item.endAt}));
  const decision={version:'recommendation-decision/1',evaluationId:evaluation.id,memoryRevision:2,stateKey:evaluation.stateKey,status:'recommend',reason:'Plan personal para lo que queda del día.',headline:'Tu plan',reviewStatus:'unknown',candidates};
  return {evaluation,decision};
}
const env = content => ({ AI_COMPLETION: async()=>({choices:[{message:{role:'assistant',content:JSON.stringify(content)}}]}) });
test('daily task reuses full memory, execution clock, tool budgets and strict timed output', async()=>{
  const {evaluation,decision}=fixture();
  const prepared=prepareRecommendationStep({evaluation,messages:[],step:0},Date.now(),['weather_current','places_search']);
  assert(prepared.payload.messages[0].content.includes('Planea tu día'));
  const memory=JSON.parse(prepared.payload.messages[0].content.split('\nNUMA_MEMORY_CONTEXT_JSON\n')[1]); assert.deepEqual(memory.files,evaluation.files);
  const data=JSON.parse(prepared.payload.messages[1].content);assert(data.executionClock.localDate);assert(data.timeOptions.length>0);assert.equal(data.limits.maxInferences,5);
  const result=await recommendationStep(env(decision),prepared); assert.equal(result.decision.dayActivities.length,decision.candidates.length);
  assert(result.decision.dayActivities.every(item=>item.source==='agent'&&item.opening==='unknown'&&!item.place));
});
test('date review is read only, weather-free, preserves activities and exposes event conflicts',async()=>{
  const {evaluation,decision}=fixture('verify');decision.reviewStatus='conflict';decision.reason='El evento sólo ocurre en su fecha original.';
  const prepared=prepareRecommendationStep({evaluation,messages:[],step:0},Date.now(),['weather_current','places_search','web_search']);
  assert(!prepared.payload.tools.some(tool=>tool.function.name.startsWith('memory_update')||tool.function.name==='weather_current'));
  const result=await recommendationStep(env(decision),prepared);assert.equal(result.decision.reviewStatus,'conflict');
  assert.deepEqual(result.decision.dayActivities,evaluation.dayPlan.plan.activities);
  decision.candidates[0].title='Otro evento';const rewritten=await recommendationStep(env(decision),prepared);assert.deepEqual(rewritten.decision.dayActivities,evaluation.dayPlan.plan.activities,'the saved plan is rebuilt from its originals');
  const call={id:'forbidden',type:'function',function:{name:'weather_current',arguments:JSON.stringify({locationEvidenceId:'location:1',targetAt:0})}};
  assert.throws(()=>recommendationTranscript(evaluation,[{role:'assistant',tool_calls:[call]}],1),/lectura/);
});
test('overlaps and escaped single-activity windows fail without dropping the original neighbors',async()=>{
  const {evaluation,decision}=fixture('replace');decision.candidates=decision.candidates.slice(0,1);
  const prepared=prepareRecommendationStep({evaluation,messages:[],step:0});
  decision.candidates[0].endAt+=60000;
  await assert.rejects(recommendationStep(env(decision),prepared),/Ventanas/);
});
test('single-activity correction locks both endpoints, and a real identity mistake receives one structured correction',async()=>{
  const {evaluation,decision}=fixture('replace');decision.candidates=decision.candidates.slice(0,1);decision.candidates[0].title='Dibuja otro objeto';decision.candidates[0].action='Dibuja las sombras de otro objeto con el lápiz.';
  const prepared=prepareRecommendationStep({evaluation,messages:[],step:0}),schema=prepared.schema.properties.candidates;
  assert.equal(schema.maxItems,1);assert.deepEqual(schema.items.properties.startAt.enum,[evaluation.dayPlan.plan.activities[0].startAt]);
  let calls=0;
  const result=await recommendationStep({AI_COMPLETION:async payload=>{
    calls++;if(calls===1)return{choices:[{message:{role:'assistant',content:JSON.stringify({...decision,evaluationId:'invented-plan-id'})}}]};
    assert(payload.response_format.json_schema.strict);return{choices:[{message:{role:'assistant',content:JSON.stringify(decision)}}]};
  }},prepared);assert.equal(result.receipt.providerCalls,2);assert.equal(result.decision.dayActivities[0].startAt,evaluation.dayPlan.plan.activities[0].startAt);
});
test('the last real inference is structured and cannot spend another call on correction',async()=>{
  const {evaluation,decision}=fixture();const prepared=prepareRecommendationStep({evaluation,messages:[],step:0,remainingInferences:1});
  assert(prepared.closing);assert(!prepared.payload.tools);let calls=0;
  decision.evaluationId='wrong';await assert.rejects(recommendationStep({AI_COMPLETION:async()=>{calls++;return{choices:[{message:{role:'assistant',content:JSON.stringify(decision)}}]};}},prepared));assert.equal(calls,1);
});
test('daily candidates share recommendation normalization: source deadlines and bare document names',async()=>{
  const {evaluation,decision}=fixture();
  evaluation.evidence=[{id:'short-goal',kind:'declaration',origin:'user',observedAt:evaluation.startedAt,validUntil:Date.now()+120000,text:'Dibujar una taza.'}];
  for(const item of decision.candidates){item.evidenceIds=['USER.md','short-goal'];item.validUntil=evaluation.startedAt+3600000;}
  const result=await recommendationStep(env(decision),prepareRecommendationStep({evaluation,messages:[],step:0}));
  assert(result.decision.candidates.every(item=>item.evidenceIds.includes('document:USER.md')&&item.validUntil===evaluation.evidence[0].validUntil));
});
test('published place hours are checked against the actual visit window, not the time of discovery',()=>{
  const place={publishedHours:'Mo-Fr 09:00-17:00',timeZone:'America/Mexico_City',opening:{state:'open'}};
  const at=value=>Date.parse(value+'-06:00');
  assert.equal(dayOpening(place,at('2026-11-13T19:30:00'),at('2026-11-13T20:00:00')),'closed');
  assert.equal(dayOpening(place,at('2026-11-13T16:00:00'),at('2026-11-13T18:00:00')),'closed');
  assert.equal(dayOpening(place,at('2026-11-13T10:00:00'),at('2026-11-13T11:00:00')),'open');
  assert.equal(dayOpening(place,at('2026-11-15T10:00:00'),at('2026-11-15T11:00:00')),'closed');
  assert.equal(dayOpening({...place,publishedHours:null},at('2026-11-13T10:00:00'),at('2026-11-13T11:00:00')),'unknown');
});
