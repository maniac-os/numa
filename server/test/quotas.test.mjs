// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UsageQuotas, DAILY_LIMITS, NETWORK_FACTOR, USAGE_RETENTION_DAYS, dailyLimits, quotaDayFor, usageKeys } from '../src/quotas.mjs';
import { memoryLimiter } from '../src/rate-limiter.mjs';

const temporary = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'numa-quota-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
const open = (t, limits) => { const quotas = new UsageQuotas(path.join(temporary(t), 'usage.sqlite'), limits); t.after(() => quotas.close()); return quotas; };
const INSTALL = '0f8fad5b-d9cb-469f-a165-70867728950e', OTHER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const DAY = 86400000;

test('each installation has its own daily calls', t => {
  const quotas = open(t);
  for (let i = 0; i < DAILY_LIMITS.calls; i++) quotas.reserveCall(INSTALL);
  assert.throws(() => quotas.reserveCall(INSTALL), /installation_quota/);
  assert.doesNotThrow(() => quotas.reserveCall(OTHER), 'another installation keeps its own quota');
  assert.equal(quotas.available(INSTALL), false);
  assert.equal(quotas.available(OTHER), true);
});

test('the daily quota resets at midnight in Mexico City, not at midnight UTC', t => {
  // 2026-11-08 00:30 UTC is still 2026-11-07 18:30 in Mexico City.
  assert.equal(quotaDayFor(Date.parse('2026-11-08T00:30:00Z')), '2026-11-07');
  assert.equal(quotaDayFor(Date.parse('2026-11-08T06:30:00Z')), '2026-11-08');
  assert.equal(quotaDayFor(Date.parse('2026-11-08T00:30:00Z'), 'UTC'), '2026-11-08', 'the zone is configurable');
  const quotas = open(t, dailyLimits({ DAILY_CALLS: '2' }));
  const evening = Date.parse('2026-11-07T23:00:00Z'), afterUtcMidnight = Date.parse('2026-11-08T01:00:00Z'), nextMorning = Date.parse('2026-11-08T13:00:00Z');
  quotas.reserveCall(INSTALL, '', evening);
  quotas.reserveCall(INSTALL, '', evening + 1);
  assert.throws(() => quotas.reserveCall(INSTALL, '', afterUtcMidnight), /installation_quota/, 'still the same day in Mexico City');
  assert.doesNotThrow(() => quotas.reserveCall(INSTALL, '', nextMorning), 'a new local day restores the quota');
  assert.throws(() => new UsageQuotas(path.join(temporary(t), 'bad.sqlite'), DAILY_LIMITS, 'Not/AZone'), RangeError);
});

test('daily limits can be lowered or raised by configuration within safe bounds', t => {
  assert.deepEqual(dailyLimits({}), DAILY_LIMITS, 'no override keeps 45 calls and 600 s');
  assert.equal(DAILY_LIMITS.calls, 45);
  const low = dailyLimits({ DAILY_CALLS: '5', DAILY_SPEECH_SECONDS: '60' });
  assert.equal(low.calls, 5); assert.equal(low.speechSeconds, 60);
  for (const bad of ['0', '-3', '401', '4.5', 'abc']) assert.equal(dailyLimits({ DAILY_CALLS: bad }).calls, 45, bad);
  const quotas = open(t, low);
  for (let i = 0; i < 5; i++) quotas.reserveCall(INSTALL);
  assert.throws(() => quotas.reserveCall(INSTALL), /installation_quota/, 'the sixth call of the day is refused');
});

test('speech reservations respect the daily seconds', t => {
  const quotas = open(t);
  for (let i = 0; i < DAILY_LIMITS.speechSeconds / 20; i++) quotas.reserveSpeech(20, INSTALL);
  assert.throws(() => quotas.reserveSpeech(20, INSTALL), /installation_quota/);
  assert.equal(quotas.available(INSTALL, '', 'speech'), false);
  assert.equal(quotas.available(INSTALL, '', 'calls'), true, 'voice and model calls are counted separately');
  for (const seconds of [0, 31, 1.5]) assert.throws(() => quotas.reserveSpeech(seconds, OTHER), /invalid_speech/);
});

test('rotating the installation identifier cannot pass the ceiling of one network address', t => {
  const quotas = open(t, dailyLimits({ DAILY_CALLS: '2', NETWORK_FACTOR: '3' }));
  assert.equal(quotas.limits.networkCalls, 6);
  let granted = 0;
  for (let i = 0; i < 20; i++) {
    // A new installation identifier on every call, always from the same address.
    try { quotas.reserveCall('install-' + i, 'address-a'); granted++; } catch (error) { assert.match(error.message, /installation_quota/); }
  }
  assert.equal(granted, 6, 'three full daily quotas for the address, not one per identifier');
  assert.equal(quotas.db.prepare("SELECT calls FROM installation_usage WHERE installation='install-19'").get(), undefined, 'a refused call leaves no counter behind');
  assert.equal(quotas.available('fresh-install', 'address-a'), false, 'the pre-check refuses the address before the shared capacity is spent');
  assert.equal(quotas.available('fresh-install', 'address-b'), true);
  assert.doesNotThrow(() => quotas.reserveCall('install-b', 'address-b'), 'another address is not affected');
  // Voice follows the same rule.
  const speech = open(t, dailyLimits({ DAILY_SPEECH_SECONDS: '40', NETWORK_FACTOR: '2' }));
  let seconds = 0;
  for (let i = 0; i < 10; i++) { try { speech.reserveSpeech(20, 'install-' + i, 'address-a'); seconds += 20; } catch { /* over the ceiling */ } }
  assert.equal(seconds, 80);
  assert.equal(speech.available('fresh-install', 'address-a', 'speech'), false);
  assert.equal(speech.available('fresh-install', 'address-a', 'calls'), true);
});

test('defaults and bounds of the network factor', () => {
  assert.equal(DAILY_LIMITS.networkCalls, DAILY_LIMITS.calls * NETWORK_FACTOR);
  assert.equal(DAILY_LIMITS.networkSpeechSeconds, DAILY_LIMITS.speechSeconds * NETWORK_FACTOR);
  assert.equal(dailyLimits({ NETWORK_FACTOR: '20' }).networkCalls, DAILY_LIMITS.calls * 20);
  for (const bad of ['0', '-1', '51', '2.5', 'abc']) assert.equal(dailyLimits({ NETWORK_FACTOR: bad }).networkCalls, DAILY_LIMITS.networkCalls, bad);
});

test('stored counters are pseudonymous and are deleted after their day', t => {
  const keys = usageKeys('s'.repeat(48), INSTALL, '203.0.113.7');
  assert.match(keys.installation, /^[a-f0-9]{32}$/); assert.match(keys.network, /^[a-f0-9]{32}$/);
  assert.notEqual(keys.installation, keys.network);
  assert.deepEqual(usageKeys('s'.repeat(48), INSTALL, '203.0.113.7'), keys, 'stable for the same caller');
  assert.notEqual(usageKeys('t'.repeat(48), INSTALL, '203.0.113.7').installation, keys.installation, 'bound to the server secret');
  const quotas = open(t);
  const now = Date.parse('2026-11-10T18:00:00Z');
  quotas.reserveCall(keys.installation, keys.network, now - 5 * DAY);
  quotas.reserveCall(keys.installation, keys.network, now);
  const stored = JSON.stringify(quotas.db.prepare('SELECT * FROM installation_usage').all());
  assert(!stored.includes(INSTALL) && !stored.includes('203.0.113.7'), 'neither the identifier nor the address is stored');
  assert.equal(quotas.purge(now), 2, 'the installation and network counters of the old day');
  assert.equal(quotas.db.prepare('SELECT count(*) AS n FROM installation_usage').get().n, 2, 'counters of the current day stay');
  assert(USAGE_RETENTION_DAYS <= 2);
});

test('a flood of new keys never resets the limiter counters of the current window', async () => {
  let now = 1000000;
  const limiter = memoryLimiter(2, 60000, 5, () => now);
  assert((await limiter.limit({ key: 'victim' })).success); assert((await limiter.limit({ key: 'victim' })).success);
  assert.equal((await limiter.limit({ key: 'victim' })).success, false);
  for (let i = 0; i < 50; i++) await limiter.limit({ key: 'flood-' + i });
  assert.equal((await limiter.limit({ key: 'victim' })).success, false, 'still limited after the flood');
  assert.equal((await limiter.limit({ key: 'late-key' })).success, false, 'unknown keys are refused once the table is full');
  now += 60000;
  assert((await limiter.limit({ key: 'victim' })).success, 'the next window starts clean');
  assert((await limiter.limit({ key: 'late-key' })).success);
});
