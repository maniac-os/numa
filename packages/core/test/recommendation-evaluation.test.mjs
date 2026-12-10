// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { validEvaluation, validDecision, evaluationBytes, RecommendationEvaluator, evaluationProblem, CLOCK_TOLERANCE_MS, decisionProblem } from '../src/recommendation/RecommendationEvaluation.ts';
import { newDayPlan } from '../src/dayplan/DayPlan.ts';
export const now = Date.UTC(2026, 10, 6, 5);
export const evaluation = () => ({ version: 'recommendation-evaluation/1', id: 'eval-1', startedAt: now, expiresAt: now + 600000,
  acceptanceId: 'acceptance-1', stateKey: 'context-1', memoryRevision: 2, timeZone: 'America/Mexico_City',
  files: { soulMd: '# Numa\nTrato sereno.', userMd: '# Persona\nLe gusta dibujar.', memoryMd: '# Continuidad\nSin compromisos conocidos.' }, evidence: [], sources: [] });
export const decision = (input = evaluation()) => ({ version: 'recommendation-decision/1', evaluationId: input.id, stateKey: input.stateKey,
  memoryRevision: input.memoryRevision, status: 'recommend', reason: 'Un paso relacionado con tu interés.', candidates: [
    { id: 'draw-1', title: '¿Un boceto pequeño?', action: 'Elige un objeto cercano y dibuja un contorno.', reason: 'Te gusta dibujar.',
      evidenceIds: ['document:USER.md'], validUntil: now + 60000, channel: 'app' }] });
test('shared contract preserves full Unicode documents, validates dates, zones and references', () => {
  assert(validEvaluation(evaluation(), now));
  assert.equal(evaluationBytes('á😀'), Buffer.byteLength('á😀'));
  assert(!validEvaluation({ ...evaluation(), timeZone: 'invented/place' }, now));
  assert(!validEvaluation({ ...evaluation(), expiresAt: now + 600001 }, now));
  const value = decision(); assert(validDecision(value, evaluation(), 2, now));
  const boundary = decision(); boundary.candidates[0].action = 'a'.repeat(240); assert(validDecision(boundary, evaluation(), 2, now));
  boundary.candidates[0].action += 'a'; assert(!validDecision(boundary, evaluation(), 2, now));
  for (const mutate of [v => v.candidates[0].evidenceIds.push('invented'), v => v.memoryRevision++,
    v => v.candidates[0].validUntil = now, v => v.evaluationId = 'other', v => v.candidates.push(v.candidates[0])]) {
    const bad = structuredClone(value); mutate(bad); assert(!validDecision(bad, evaluation(), 2, now));
  }
});
test('candidate cannot outlive cited observations and unavailable/fixture evidence is rejected', () => {
  const input = evaluation(); input.evidence = [{ id: 'obs', kind: 'observation', origin: 'emulator', observedAt: now - 1000, validUntil: now + 30000, text: '30 pasos entre contadores.' }];
  const value = decision(); value.candidates[0].evidenceIds = ['obs'];
  // Momentary sensor evidence does not cap a card: it is shown until a relevant change.
  assert(validDecision(value, input, 2, now)); value.candidates[0].validUntil = now + 20000;
  assert(validDecision(value, input, 2, now)); assert(!validDecision(value, input, 2, now + 30000), 'expired evidence still cannot found a new decision');
  input.evidence.push({ id: 'goal', kind: 'commitment', origin: 'user', observedAt: now - 1000, validUntil: now + 30000, text: 'Entregar' });
  value.candidates[0].evidenceIds = ['goal']; value.candidates[0].validUntil = now + 40000; assert(!validDecision(value, input, 2, now), 'declarations still cap the card');
  input.evidence[0].origin = 'fixture'; assert(!validEvaluation(input, now));
});
test('bounded loop cancels delayed decisions, never executes foreign tools or overlaps evaluations', async () => {
  const evaluator = new RecommendationEvaluator(); let resolve, executions = 0, authorized = true;
  const port = { now: () => now, authorized: () => authorized, stateKey: () => 'context-1', memoryRevision: () => 2,
    step: () => new Promise(r => { resolve = r; }), execute: async () => { executions++; return '{}'; }, cancel() {} };
  const pending = evaluator.evaluate(evaluation(), port);
  assert.equal((await evaluator.evaluate(evaluation(), port)).status, 'busy');
  authorized = false; resolve({ message: { role: 'assistant', content: JSON.stringify(decision()) }, decision: decision() });
  assert.equal((await pending).status, 'invalidated'); assert.equal(executions, 0);
  authorized = true;
  port.step = async () => ({ message: { role: 'assistant', tool_calls: [{ id: 'x', type: 'function', function: { name: 'reminders_propose_create', arguments: '{"text":"invented"}' } }] } });
  assert.equal((await evaluator.evaluate(evaluation(), port)).status, 'invalid_response'); assert.equal(executions, 0);
});
test('loop permits its own committed memory revision but rejects unrelated edits and stops at four inferences/twelve tools', async () => {
  const input = evaluation(); let revision = 2, operations = 0, steps = 0;
  input.evidence = Array.from({ length: 12 }, (_, i) => ({ id: `source-${Math.floor(i / 4)}-${i % 4}`, kind: 'observation', origin: 'emulator', observedAt: now - 1000, validUntil: now + 60000, text: 'Observación delimitada.' }));
  const port = { now: () => now, authorized: () => true, stateKey: () => 'context-1', memoryRevision: () => revision,
    step: async (_input, _messages, step) => {
      steps++;
      if (step === 3) { const value = decision(input); value.memoryRevision = revision; return { message: { role: 'assistant', content: JSON.stringify(value) }, decision: value }; }
      return { message: { role: 'assistant', tool_calls: Array.from({ length: 4 }, (_, i) => ({ id: `tool-${step}-${i}`, type: 'function', function: {
        name: 'context_read', arguments: JSON.stringify({ evidenceIds: [`source-${step}-${i}`] }) } })) } };
    }, execute: async () => { operations++; return '{"status":"read"}'; }, cancel() {} };
  const outcome = await new RecommendationEvaluator().evaluate(input, port);
  assert.equal(outcome.status, 'validated'); assert.equal(operations, 12); assert.equal(steps, 4);
  port.step = async () => ({ message: { role: 'assistant', tool_calls: [{ id: 'write', type: 'function', function: { name: 'memory_update', arguments: JSON.stringify({
    operation: 'write_document', document: 'USER.md', expectedRevision: 2, text: 'Le gusta dibujar.', evidenceIds: ['fact'], basis: 'explicit' }) } }] } });
  port.execute = async () => { revision = 3; return '{"status":"committed","revision":3}'; };
  let count = 0; const writeStep = port.step;
  port.step = async (...args) => { if (!count++) return writeStep(...args); const value = decision(input); value.memoryRevision = 3; return { message: { role: 'assistant' }, decision: value }; };
  assert.equal((await new RecommendationEvaluator().evaluate(input, port)).status, 'validated');
  revision = 2; port.step = async () => { revision = 8; return { message: { role: 'assistant' }, decision: decision() }; };
  assert.equal((await new RecommendationEvaluator().evaluate(input, port)).status, 'invalidated');
});

test('rejections name the broken rule without content; the server tolerates a small clock skew', () => {
  assert.equal(evaluationProblem(evaluation(), now), '');
  const ahead = { ...evaluation(), startedAt: now + 150, expiresAt: now + 150 + 600000 };
  assert.equal(evaluationProblem(ahead, now), 'started_at', 'the watch itself never accepts a future start');
  assert.equal(evaluationProblem(ahead, now, CLOCK_TOLERANCE_MS), '');
  assert.equal(evaluationProblem({ ...evaluation(), startedAt: now + CLOCK_TOLERANCE_MS + 1, expiresAt: now + CLOCK_TOLERANCE_MS + 1 + 600000 }, now, CLOCK_TOLERANCE_MS), 'started_at');
  assert.equal(evaluationProblem({ ...evaluation(), timeZone: 'invented/place' }, now), 'time_zone');
  const bad = evaluation(); bad.evidence = [{ id: 'plan:x', kind: 'declaration', origin: 'device', observedAt: now, validUntil: now + 1000, text: '{}' }];
  assert.equal(evaluationProblem(bad, now), 'evidence_item:declaration:plan');
});
test('decision rejections name the rule; the «Ver más» reason allows 400 characters', () => {
  const value = decision(); value.candidates[0].reason = 'a'.repeat(400);
  assert.equal(decisionProblem(value, evaluation(), 2, now), '');
  value.candidates[0].reason += 'a'; assert.equal(decisionProblem(value, evaluation(), 2, now), 'candidate_reason');
  const revision = decision(); assert.equal(decisionProblem(revision, evaluation(), 3, now), 'revision');
});

test('a rejected day decision continues within the same eight actual calls without executing a fictitious tool',async()=>{
  const input=evaluation();input.dayPlan={version:'day-plan-request/2',operation:'generate',plan:newDayPlan('repair',now,input.timeZone),activityId:'',correction:'',requestedAt:now,maxActivities:4,datePolicy:'auto',replacementMode:'fixed'};
  const remaining=[],messages=[],value={...decision(input),status:'no_opportunity',candidates:[]};
  const outcome=await new RecommendationEvaluator().evaluate(input,{now:()=>now,authorized:()=>true,stateKey:()=>input.stateKey,memoryRevision:()=>input.memoryRevision,cancel(){},
    execute:async()=>{throw Error('A rejected decision is not a tool.');},step:async(_input,history,step,budget)=>{
      remaining.push(budget);messages.push(structuredClone(history));
      return step===0?{retry:true,receipt:{providerCalls:2},message:{role:'assistant',content:JSON.stringify({version:'day-plan-repair/1',reason:'Falta comprobar un traslado.'})}}:
        {receipt:{providerCalls:1},message:{role:'assistant',content:JSON.stringify(value)},decision:value};
    }});
  assert.equal(outcome.status,'validated');assert.equal(outcome.inferences,3);assert.equal(outcome.tools,0);assert.deepEqual(remaining,[8,6]);assert.equal(messages[1].length,1);
});

test('every rejected evaluation names its reason as a short code, never model text', async () => {
  const evaluator = new RecommendationEvaluator(); let authorized = true;
  const port = { now: () => now, authorized: () => authorized, stateKey: () => 'context-1', memoryRevision: () => 2,
    step: async () => ({ message: { role: 'assistant', tool_calls: [{ id: 'x', type: 'function', function: { name: 'reminders_propose_create', arguments: '{"text":"invented"}' } }] } }),
    execute: async () => '{}', cancel() {} };
  assert.equal((await evaluator.evaluate(evaluation(), port)).reason, 'tool_call_invalid');
  port.step = async () => ({ message: { role: 'assistant', content: '{}' } });
  assert.equal((await evaluator.evaluate(evaluation(), port)).reason, 'no_decision');
  const broken = decision(); broken.status = 'maybe';
  port.step = async () => ({ message: { role: 'assistant', content: JSON.stringify(broken) }, decision: broken });
  assert.equal((await evaluator.evaluate(evaluation(), port)).reason, 'decision:status');
  authorized = false; port.step = async () => ({ message: { role: 'assistant', content: '{}' } });
  assert.equal((await evaluator.evaluate(evaluation(), port)).reason, 'stale:not_authorized');
});
