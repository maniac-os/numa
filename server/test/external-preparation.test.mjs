// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { externalConfiguration, externalOperation, EXTERNAL_EVALUATION_LIMITS } from '../src/external/config.mjs';
import { ExternalQuota } from '../src/external/quota.mjs';

function temporary(t) {
  const parent = fs.realpathSync(os.tmpdir()), dir = fs.mkdtempSync(path.join(parent, 'numa-external-'));
  const disposers = [];
  t.after(() => {
    for (const dispose of disposers) dispose();
    const resolved = fs.realpathSync(dir);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('numa-external-')) throw Error('Unexpected temporary removal');
    fs.rmSync(dir, { recursive: true });
  });
  return { dir, dispose: callback => disposers.push(callback) };
}
function quota(t) {
  const temp = temporary(t), value = new ExternalQuota(path.join(temp.dir, 'quota.sqlite'));
  temp.dispose(() => value.close()); return value;
}

test('configuration reports missing credentials without leaking keys or enabling unsupported products', () => {
  const env = { GEOAPIFY_API_KEY: 'geo-private', BRAVE_SEARCH_API_KEY: 'brave-private' };
  const config = externalConfiguration(env);
  assert.equal(config.providers.weatherapi.status, 'not_configured');
  assert.equal(config.providers.geoapify.status, 'configured');
  assert.equal(config.providers.brave.cacheSeconds, 0);
  assert.doesNotMatch(JSON.stringify(config), /geo-private|brave-private/);
  assert.equal(externalOperation(env, 'weather_current').status, 'not_configured');
  assert.equal(externalOperation(env, 'brave_place_search').status, 'unsupported_operation');
  assert.equal(externalOperation(env, 'https://attacker.test').status, 'unsupported_operation');
  assert.equal(externalOperation(env, 'places_search').endpoint, 'https://api.geoapify.com/v2/places');
  assert.equal(externalOperation(env, '__proto__').status, 'unsupported_operation');
  assert.equal(EXTERNAL_EVALUATION_LIMITS.placesSearch, 3);
});

test('placeholder or blank keys never count as configured', () => {
  for (const key of ['YOUR_KEY', 'your-key', 'example', 'placeholder', '   ', ''])
    assert.equal(externalConfiguration({ GEOAPIFY_API_KEY: key }).providers.geoapify.configured, false, key);
  assert.equal(externalOperation({}, 'weather_current').status, 'not_configured');
});

test('reservations are durable, replay-safe and share rate/credit limits between connections', t => {
  const temp = temporary(t), file = path.join(temp.dir, 'quota.sqlite');
  const a = new ExternalQuota(file), b = new ExternalQuota(file); temp.dispose(() => { a.close(); b.close(); });
  const now = Date.UTC(2026, 10, 5, 12);
  assert.equal(a.reserve('places_search', 'one', now).status, 'reserved');
  assert.equal(b.reserve('places_search', 'one', now + 1000).status, 'duplicate');
  assert.equal(b.reserve('place_details', 'one', now + 1000).status, 'conflict');
  assert.equal(b.reserve('place_details', 'two', now).status, 'rate_limited');
  assert.equal(b.reserve('place_details', 'two', now + 500).status, 'reserved');
  assert.equal(a.status(now).providers.geoapify.dayCredits, 2);
  a.settle('one', { completed: true });
  assert.equal(b.status(now).providers.geoapify.uncertainCalls, 1);
});

test('failed/uncertain calls retain credit across reopening and Retry-After survives restart', t => {
  const temp = temporary(t), file = path.join(temp.dir, 'quota.sqlite'), now = Date.UTC(2026, 10, 5, 12);
  const first = new ExternalQuota(file);
  first.reserve('web_search', 'timeout', now); first.settle('timeout', { retryAt: now + 60000 }); first.close();
  const second = new ExternalQuota(file); temp.dispose(() => second.close());
  assert.equal(second.status(now).providers.brave.dayCredits, 1);
  assert.equal(second.status(now).providers.brave.uncertainCalls, 1);
  assert.deepEqual(second.reserve('web_search', 'after-timeout', now + 2000), { status: 'rate_limited', retryAt: now + 60000 });
  assert.equal(second.reserve('web_search', 'after-timeout', now + 60000).status, 'reserved');
});

test('daily and monthly caps fail closed and a new period opens again', t => {
  const value = quota(t), now = Date.UTC(2026, 10, 5, 12);
  value.db.prepare('INSERT INTO external_usage VALUES(?,?,?)').run('brave', '2026-11-05', 100);
  assert.equal(value.reserve('web_search', 'daily-limit', now).status, 'quota_exhausted');
  value.db.prepare('INSERT INTO external_usage VALUES(?,?,?)').run('brave', '2026-11', 1000);
  assert.equal(value.reserve('web_search', 'month-limit', now + 86400000).status, 'quota_exhausted');
  assert.equal(value.reserve('web_search', 'new-month', Date.UTC(2026, 11, 1)).status, 'reserved');
  assert.equal(value.reserve('unknown', 'bad', now).status, 'invalid_request');
  assert.equal(value.reserve('web_search', '../invalid', now).status, 'invalid_request');
});
