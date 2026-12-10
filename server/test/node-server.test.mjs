// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNumaServer, modelFromConfig, speechFromConfig } from '../src/node/server.mjs';
import { openDatabase } from '../src/node/sqlite.mjs';
import { bundle } from './helpers/legal.mjs';

const DAY = 86400000;
const SECRET = 'test-node-server-session-secret-32b';
const INSTALL = '0f8fad5b-d9cb-469f-a165-70867728950e';
const temporary = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'numa-server-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };

async function start(t, config = {}, overrides = {}) {
  const dir = temporary(t), lines = [];
  const server = await createNumaServer({ SESSION_SECRET: SECRET, NUMA_DATA_DIR: dir, ...config }, { complete: null, speech: [], log: line => lines.push(line), ...overrides });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { dir, lines, call: (pathname, init = {}) => fetch(base + pathname, init) };
}
const json = (token, body, extra = {}) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...extra }, body: JSON.stringify(body) });
const sessionToken = async call => (await (await call('/v1/session', { method: 'POST' })).json()).token;

test('the server refuses to start without a strong session secret and rejects unknown providers', async () => {
  await assert.rejects(createNumaServer({ SESSION_SECRET: 'short' }), /SESSION_SECRET/);
  await assert.rejects(modelFromConfig({ MODEL_PROVIDER: 'other' }), /unknown MODEL_PROVIDER/);
  await assert.rejects(speechFromConfig({ SPEECH_PROVIDERS: 'other' }), /unknown speech provider/);
  assert.equal(await modelFromConfig({}), null);
  assert.deepEqual(await speechFromConfig({}), []);
  assert.equal(typeof await modelFromConfig({ MODEL_PROVIDER: 'openai', OPENAI_BASE_URL: 'https://llm.test/v1', OPENAI_MODEL: 'test' }), 'function');
  assert.equal((await speechFromConfig({ SPEECH_PROVIDERS: 'openai', OPENAI_BASE_URL: 'https://stt.test/v1' })).length, 1);
});

test('health, legal pages and unknown routes, all with the security headers', async t => {
  const legal = path.join(temporary(t), 'bundle.json'); fs.writeFileSync(legal, JSON.stringify(bundle()));
  const { call } = await start(t, { LEGAL_BUNDLE_PATH: legal });
  const health = await call('/health');
  assert.equal(health.status, 200); assert.deepEqual(await health.json(), { service: 'numa', status: 'ok' });
  const privacy = await call('/privacy');
  assert.equal(privacy.status, 200); assert.match(await privacy.text(), /Borrador de desarrollo/);
  assert.equal(privacy.headers.get('Strict-Transport-Security'), 'max-age=31536000');
  const missing = await call('/v2/memory/read', { method: 'POST' });
  assert.equal(missing.status, 404); assert.equal(missing.headers.get('Cache-Control'), 'no-store');
});

test('browser origins and other hosts are refused before any route runs', async t => {
  const open = await start(t);
  assert.equal((await open.call('/v1/session', { method: 'POST', headers: { Origin: 'https://example.org' } })).status, 403);
  const hosted = await start(t, { PUBLIC_HOST: 'numa.example.org' });
  assert.equal((await hosted.call('/v1/session', { method: 'POST' })).status, 403, 'the Host header is 127.0.0.1, not the public host');
  assert.equal((await hosted.call('/health')).status, 200, 'local health stays available to operators');
});

test('behind a proxy the configured header is the only client address and requests without it are refused', async t => {
  const { call } = await start(t, { TRUSTED_PROXY_HEADER: 'X-Forwarded-For' });
  assert.equal((await call('/v1/session', { method: 'POST' })).status, 403);
  const ok = await call('/v1/session', { method: 'POST', headers: { 'X-Forwarded-For': '203.0.113.7, 10.0.0.1' } });
  assert.equal(ok.status, 200); assert.ok((await ok.json()).token);
});

test('a forged client address header never reaches the API', async t => {
  const { call } = await start(t);
  // The per-address limit (30 a minute) keys on X-Numa-Client-IP; the server overwrites whatever the caller sent.
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await call('/v1/session', { method: 'POST', headers: { 'X-Numa-Client-IP': 'forged-' + i } })).status);
  assert.deepEqual(statuses.slice(0, 30), Array(30).fill(200));
  assert.equal(statuses[30], 429, 'rotating the forged header does not escape the per-address limit');
});

test('the daily quota answers 429 with Retry-After before the model is called', async t => {
  let calls = 0;
  const complete = async () => { calls++; return { choices: [{ message: { content: JSON.stringify({ nickname: 'Noa', reply: 'Hola, Noa.' }) } }] }; };
  const { call, lines } = await start(t, { DAILY_CALLS: '1', NETWORK_FACTOR: '1' }, { complete });
  const token = await sessionToken(call);
  const headers = { 'X-Numa-Installation': INSTALL };
  await call('/v1/onboarding/turn', json(token, { field: 'nickname', answer: 'Noa', profile: {} }, headers));
  const blocked = await call('/v1/onboarding/turn', json(token, { field: 'nickname', answer: 'Noa', profile: {} }, headers));
  assert.equal(blocked.status, 429); assert.equal(blocked.headers.get('Retry-After'), '3600');
  assert.equal((await blocked.json()).error.code, 'daily_quota');
  assert.equal(calls, 1);
  assert.ok(lines.every(line => !line.includes('Noa')), 'logs never carry request content');
});

test('stored counters are pseudonymous and the database drops reservations and quotas of past days', async t => {
  const db = openDatabase(path.join(temporary(t), 'numa.sqlite'));
  t.after(() => db.close());
  const now = Date.parse('2026-11-10T18:00:00Z'), run = (sql, ...values) => db.prepare(sql).bind(...values).run();
  await run('INSERT INTO inference_requests VALUES(?,?,?)', 'ephemeral:abc', 'turn-old', now - 3 * DAY);
  await run('INSERT INTO inference_requests VALUES(?,?,?)', 'ephemeral:abc', 'turn-new', now - 3600000);
  await run('INSERT INTO quota(key,used) VALUES(?,?)', 'ephemeral:abc:2026-11-05', 4);
  await run('INSERT INTO quota(key,used) VALUES(?,?)', 'global:2026-11-10', 9);
  assert.equal(db.purge(now), 2);
  const count = async table => (await db.prepare('SELECT count(*) AS n FROM ' + table).first()).n;
  assert.equal(await count('inference_requests'), 1); assert.equal(await count('quota'), 1);
  assert.equal(db.purge(now), 0, 'idempotent');
});

test('migrations run once and the server keeps no other tables', t => {
  const file = path.join(temporary(t), 'numa.sqlite');
  openDatabase(file).close();
  const db = openDatabase(file); t.after(() => db.close());
  const tables = db.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => row.name);
  assert.deepEqual(tables, ['inference_requests', 'quota']);
});
