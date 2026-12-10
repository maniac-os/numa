// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_PATHS, SECURITY_HEADERS, servedRoute, handle } from '../src/router.mjs';
import { database } from './helpers/database.mjs';
import { legalEnv } from './helpers/legal.mjs';

const allow = { limit: async () => ({ success: true }) };
const env = t => { const db = database(); t.after(() => db.sql.close());
  return { ...legalEnv(), AMBIENT_DB: db, SESSION_SECRET: 'test-router-session-secret-32-bytes!', IP_LIMITER: allow, SESSION_LIMITER: allow }; };
const call = (bindings, method, path, init = {}) => handle(new Request('https://numa.test' + path, { method, ...init }), bindings);

test('the server only serves the routes of the watch client', () => {
  for (const pathname of ['/v1/session', ...AI_PATHS]) assert(servedRoute('POST', pathname), pathname);
  for (const pathname of ['/health', '/privacy', '/terms']) assert(servedRoute('GET', pathname), pathname);
  // Routes that would persist personal data on the server do not exist.
  for (const pathname of ['/v2/installations/register', '/v2/sessions/renew', '/v2/sessions/revoke', '/v2/consents', '/v2/memory/read', '/v2/memory/sync',
    '/v2/context', '/v2/opportunities/list', '/v2/opportunities/respond', '/v2/opportunities/result', '/v2/data/delete', '/v2/legal/events',
    '/v2/recommendations/invalidate', '/v2/anything', '/', '/constructor'])
    assert.equal(servedRoute('POST', pathname), false, pathname);
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD', 'constructor', '__proto__']) assert.equal(servedRoute(method, '/v2/agent/step'), false, method);
  assert.equal(servedRoute('POST', '/privacy'), false);
  assert.match(SECURITY_HEADERS['Strict-Transport-Security'], /^max-age=\d{8,}$/);
  assert.equal(SECURITY_HEADERS['Cache-Control'], 'no-store');
});

test('health answers without configuration and every response carries the security headers', async t => {
  const health = await call({}, 'GET', '/health');
  assert.equal(health.status, 200); assert.deepEqual(await health.json(), { service: 'numa', status: 'ok' });
  const missing = await call(env(t), 'POST', '/v2/memory/read');
  assert.equal(missing.status, 404); assert.equal((await missing.json()).error.code, 'not_found');
  for (const result of [health, missing, await call(env(t), 'GET', '/privacy')])
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(result.headers.get(name), value, name);
});

test('legal pages come from the configured bundle and fail closed without one', async t => {
  const bindings = env(t);
  const privacy = await call(bindings, 'GET', '/privacy'), terms = await call(bindings, 'GET', '/terms');
  assert.equal(privacy.status, 200); assert.ok((await privacy.text()).includes(bindings.LEGAL_BUNDLE.privacy.title));
  assert.equal(terms.status, 200); assert.ok((await terms.text()).includes(bindings.LEGAL_BUNDLE.terms.title));
  assert.match(privacy.headers.get('Content-Security-Policy'), /default-src 'none'/);
  assert.equal((await call({}, 'GET', '/terms')).status, 503);
});

test('v1 and v2 routes reach their handlers behind the signed session', async t => {
  const bindings = env(t);
  const session = await call(bindings, 'POST', '/v1/session');
  assert.equal(session.status, 200); const { token } = await session.json(); assert.ok(token);
  const json = body => ({ headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const onboarding = await call(bindings, 'POST', '/v1/onboarding/turn', json({ field: 'nickname', answer: 'Noa', profile: {} }));
  assert.equal(onboarding.status, 503, 'no model provider injected');
  const turn = await call(bindings, 'POST', '/v2/conversation/turn', json({ turnId: 't', aiConsent: true, turns: [{ id: 't', role: 'user', text: 'Hola' }],
    memory: { revision: 0, files: { soulMd: '# Numa', userMd: '# Persona', memoryMd: '# Continuidad' }, records: [] } }));
  assert.equal(turn.status, 503); assert.equal((await turn.json()).error.code, 'not_configured');
  assert.equal((await call(bindings, 'POST', '/v2/conversation/turn', { headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
});
