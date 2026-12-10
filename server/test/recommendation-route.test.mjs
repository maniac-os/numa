// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/api/v2.mjs';
import { session } from '../src/http.mjs';
import { database } from './helpers/database.mjs';
import { legalEnv, acceptance } from './helpers/legal.mjs';

// Real routing and SQL; only the model is injected.
function recommendationEnvironment(t, completion) {
  const db = database(); t.after(() => db.sql.close());
  const allow = { limit: async () => ({ success: true }) };
  const env = { ...legalEnv(), AI_COMPLETION: completion, AMBIENT_DB: db, SESSION_SECRET: 'test-session-secret-long-enough-for-signing', IP_LIMITER: allow, SESSION_LIMITER: allow };
  return { env, sql: db.sql, post: async (path, body = {}, token = '') => worker.fetch(new Request('https://test.local' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }), env) };
}

test('authenticated recommendation step reserves once, rejects replay/old consent/invalid data before another inference', async t => {
  let calls = 0;
  const h = recommendationEnvironment(t, async payload => { calls++; const data = JSON.parse(payload.messages[1].content);
    return { choices: [{ message: { role: 'assistant', content: JSON.stringify({ version: 'recommendation-decision/1', evaluationId: data.evaluation.id,
      memoryRevision: 1, stateKey: 'ctx', status: 'no_opportunity', reason: 'Sin datos suficientes.', candidates: [] }) } }] }; });
  const { token } = await session(h.env.SESSION_SECRET); const now = Date.now();
  const authorization = { ...acceptance(), id: 'acceptance' };
  const body = { aiConsent: true, memoryAuthorization: authorization, step: 0, messages: [], evaluation: { version: 'recommendation-evaluation/1',
    id: 'route', startedAt: now, expiresAt: now + 600000, acceptanceId: 'acceptance', stateKey: 'ctx', memoryRevision: 1, timeZone: 'UTC',
    files: { soulMd: '# Numa', userMd: '# Persona', memoryMd: '# Continuidad' }, evidence: [], sources: [] } };
  assert.equal((await h.post('/v2/recommendations/step', body)).status, 401);
  assert.equal((await h.post('/v2/recommendations/step', { ...body, memoryAuthorization: { ...authorization, materialVersion: 4 } }, token)).status, 403);
  assert.equal((await h.post('/v2/recommendations/step', body, token)).status, 200);
  assert.equal((await h.post('/v2/recommendations/step', body, token)).status, 409); assert.equal(calls, 1);
  assert.equal(h.sql.prepare('SELECT count(*) AS n FROM inference_requests').get().n, 1);
  delete h.env.AI_COMPLETION; assert.equal((await h.post('/v2/recommendations/step', body, token)).status, 503);
});

test('external tools need both the runtime and a legal bundle that covers them', async t => {
  const h = recommendationEnvironment(t, async () => { throw new Error('no model call expected'); });
  const { token } = await session(h.env.SESSION_SECRET); const now = Date.now();
  const body = { aiConsent: true, memoryAuthorization: { ...acceptance(), id: 'acceptance' }, call: { id: 'c', type: 'function', function: { name: 'weather_current', arguments: '{}' } },
    evaluation: { version: 'recommendation-evaluation/1', id: 'tools', startedAt: now, expiresAt: now + 600000, acceptanceId: 'acceptance', stateKey: 'ctx',
      memoryRevision: 1, timeZone: 'UTC', files: { soulMd: '# Numa', userMd: '# Persona', memoryMd: '# Continuidad' }, evidence: [], sources: [] } };
  assert.equal((await h.post('/v2/recommendations/tool', body, token)).status, 503, 'no runtime injected');
  let executed = 0;
  h.env.EXTERNAL_RUNTIME = { execute: async () => { executed++; return { status: 'empty' }; } };
  assert.equal((await h.post('/v2/recommendations/tool', body, token)).status, 200);
  h.env.LEGAL_BUNDLE = { ...h.env.LEGAL_BUNDLE, manifest: { ...h.env.LEGAL_BUNDLE.manifest, externalPolicy: 'none' } };
  const other = { ...body, memoryAuthorization: { ...body.memoryAuthorization, externalPolicy: 'none' } };
  assert.equal((await h.post('/v2/recommendations/tool', other, token)).status, 503, 'documents without external sources keep the tools closed');
  assert.equal(executed, 1);
});
