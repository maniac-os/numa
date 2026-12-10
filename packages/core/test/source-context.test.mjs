// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { validReading, stepDelta, validFix, retainedReadings, contextScenario, observedStepsToday } from '../src/context/SourceContext.ts';
const now = 1800000000000;
const reading = { id: 's1', kind: 'steps_total', source: 'sensor', origin: 'device', observedAt: now - 1000, receivedAt: now, value: 100, unit: 'steps_since_boot', quality: 'unverified', segmentId: 'boot1' };
test('observed daily steps require matching local day, zone and continuous segment', () => {
  const day = new Date(now).toDateString(), offset = new Date(now).getTimezoneOffset();
  const first = { ...reading, localDay: day, utcOffset: offset };
  const last = { ...first, id: 's2', observedAt: now, value: 110 };
  assert.equal(observedStepsToday([first, last], now), 10);
  assert.equal(observedStepsToday([first, { ...last, segmentId: 'other' }], now), 0);
  assert.equal(observedStepsToday([{ ...first, localDay: 'another day' }, last], now), 0);
  assert.equal(observedStepsToday([{ ...first, utcOffset: offset + 60 }, last], now), 0);
  assert.equal(observedStepsToday([last], now), 0);
});
test('counter resets, segment changes, duplicate times and mixed origins produce no delta', () => {
  assert.equal(stepDelta(reading, { ...reading, observedAt: now, value: 110 }), 10);
  for (const patch of [{ value: 3 }, { segmentId: 'boot2' }, { observedAt: reading.observedAt }, { origin: 'fixture' }, { kind: 'steps_daily' }]) {
    assert.equal(stepDelta(reading, { ...reading, observedAt: now, ...patch }), null);
  }
});
test('invalid, future, missing-source and negative observations are rejected', () => {
  assert.equal(validReading(reading, now), true);
  for (const patch of [{ value: NaN }, { value: -1 }, { observedAt: now + 1 }, { source: '' }, { value: 1.5 }]) assert.equal(validReading({ ...reading, ...patch }, now), false);
});
test('wear and pulse preserve documented units and unknown values', () => {
  assert.equal(validReading({ ...reading, kind: 'wear', value: 2 }, now), false);
  assert.equal(validReading({ ...reading, kind: 'heart_rate', value: 0, unit: 'bpm' }, now), false);
  assert.equal(validReading({ ...reading, kind: 'heart_rate', value: 80, unit: 'bpm' }, now), true);
});
test('locations need current timestamps, valid coordinates and known accuracy', () => {
  const fix = { latitude: 19.4, longitude: -99.1, accuracy: 100, observedAt: now, origin: 'emulator' };
  assert.equal(validFix(fix, now), true);
  for (const patch of [{ accuracy: 0 }, { latitude: 91 }, { longitude: Infinity }, { observedAt: now + 1 }, { observedAt: now - 300001 }]) assert.equal(validFix({ ...fix, ...patch }, now), false);
});
test('retention and origin boundaries keep fixtures out of device history', () => {
  const scenario = contextScenario(now);
  assert.equal(scenario.length, 3);
  assert.equal(retainedReadings(scenario, now, 'device').length, 0);
  assert.equal(retainedReadings(scenario, now, 'fixture').length, 3);
  assert.equal(retainedReadings([{ ...reading, observedAt: now - 15 * 86400000 }], now, 'device').length, 0);
  assert.equal(retainedReadings([{ ...reading, kind: 'sleep', startTime: now - 16 * 86400000, endTime: now - 15 * 86400000, observedAt: now - 15 * 86400000 }], now, 'device').length, 1);
});
