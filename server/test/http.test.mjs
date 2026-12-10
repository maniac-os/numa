// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { session, authenticate, bodyJson, response } from '../src/http.mjs';

const SECRET = 'test-only-32-byte-secret-for-numa-tests';
const request = (headers = {}, body) => new Request('https://numa.test/v1/onboarding/turn', { method: 'POST', headers, body });
const status = async promise => { try { await promise; return 200; } catch (error) { return error.status; } };

test('sessions are signed tokens valid for one hour', async () => {
  const before = Date.now(), { token, expiresAt } = await session(SECRET);
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert(expiresAt >= before + 3_600_000 && expiresAt <= Date.now() + 3_600_000);
  assert.equal(typeof await authenticate(request({ Authorization: 'Bearer ' + token }), SECRET), 'string');
});

test('missing, forged, oversized and foreign tokens are rejected as an expired session', async () => {
  const { token } = await session(SECRET);
  for (const bearer of ['', 'garbage', token.replace(/.$/, '!'), token + '.extra', 'x'.repeat(501)]) {
    await assert.rejects(authenticate(request({ Authorization: 'Bearer ' + bearer }), SECRET), error => error.status === 401 && error.code === 'session_expired');
  }
  await assert.rejects(authenticate(request({ Authorization: 'Bearer ' + token }), SECRET + '-different'), error => error.code === 'session_expired');
});

test('a missing or short secret fails closed instead of signing', async () => {
  for (const secret of [undefined, '', 'short']) await assert.rejects(session(secret), error => error.status === 503 && error.code === 'not_configured');
});

test('request bodies need JSON, valid syntax and a bounded size', async () => {
  const json = { 'Content-Type': 'application/json' };
  assert.deepEqual(await bodyJson(request(json, '{"a":1}')), { a: 1 });
  assert.equal(await status(bodyJson(request({ 'Content-Type': 'text/plain' }, '{}'))), 415);
  assert.equal(await status(bodyJson(request(json, '{nope'))), 400);
  assert.equal(await status(bodyJson(request(json, JSON.stringify({ text: 'x'.repeat(13000) })))), 413);
  assert.equal(await status(bodyJson(request(json, JSON.stringify({ text: 'x'.repeat(13000) })), 20000)), 200);
});

test('responses are never cached and rate limits carry retry information', async () => {
  const limited = response({ error: { code: 'rate_limit' } }, 429);
  assert.equal(limited.headers.get('Retry-After'), '60');
  assert.equal(limited.headers.get('Cache-Control'), 'no-store');
  assert.equal(response({ ok: true }).headers.get('Retry-After'), null);
});
