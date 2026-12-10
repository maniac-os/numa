// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { coarseArea } from '../src/context/CapturePolicy.ts';
for (const latitude of [0, 19.4326, -45, 89.999]) test('coarse bounds include uncertainty at latitude ' + latitude, () => {
  for (const accuracy of [5, 2000, 10000]) {
    const fix = { latitude, longitude: 116.123456, accuracy, observedAt: 1800000000000, origin: 'emulator' };
    const area = coarseArea(fix);
    assert.ok(area.south <= latitude && area.north >= latitude);
    assert.ok(area.west <= fix.longitude && area.east >= fix.longitude);
    assert.ok(area.north - area.south >= 0.019);
    assert.equal('latitude' in area, false); assert.equal('longitude' in area, false);
    assert.equal(area.origin, 'emulator');
  }
});

test('uncertainty crossing the date line cannot imply a narrow longitude area', () => {
  const area = coarseArea({ latitude: 19, longitude: 179.9999, accuracy: 1000, observedAt: 1800000000000, origin: 'device' });
  assert.equal(area.west, -180); assert.equal(area.east, 180);
});
