// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ContextClock, PatternInput, ResponseSeries } from '../../../packages/core/src/context/ContextPatterns.ts';
import { StayAccumulator } from '../../../packages/core/src/context/SpatialContext.ts';
import type { SourceReading } from '../../../packages/core/src/context/SourceContext.ts';

// Synthetic inputs for the ContextPatterns vectors: an hour of steps and a short stay on each day.
export function patternScenario(clock: ContextClock, complete: boolean): PatternInput {
  const input: PatternInput = { clock, origin: 'fixture', steps: [], stays: [], stepsStatus: 'available', staysStatus: 'available', stepsComplete: true, staysComplete: true };
  const recentHour = Math.floor((clock.now - clock.utcOffset * 60000) / 3600000) * 3600000 + clock.utcOffset * 60000 - 3600000;
  for (let d = 0; d < (complete ? 7 : 2); d++) {
    const start = recentHour - d * 86400000;
    for (let m = 0; m < 60; m++) {
      const time = start + m * 60000;
      const value: SourceReading = { id: 'fixture:pattern:' + d + ':' + m, kind: 'steps_total', origin: 'fixture', source: 'fixture.steps_total',
        observedAt: time, receivedAt: time, value: m * 3, unit: 'steps_since_boot', quality: 'synthetic', segmentId: 'fixture:' + d, timeZone: clock.timeZone, utcOffset: clock.utcOffset };
      input.steps.push(value);
    }
    const dwell = new StayAccumulator();
    for (let m = 0; m <= 10; m += 5) {
      const time = start + m * 60000;
      const stay = dwell.observe({ latitude: 19.4326, longitude: -99.1332, accuracy: 20, observedAt: time, origin: 'fixture' }, 'fixture:' + d, clock.timeZone, clock.utcOffset, time);
      if (stay) input.stays.push(stay);
    }
  }
  return input;
}
export function patternResponses(clock: ContextClock, complete: boolean): ResponseSeries {
  const result: ResponseSeries = { status: 'available', complete: true, items: [] };
  const start = Math.floor((clock.now - clock.utcOffset * 60000) / 3600000) * 3600000 + clock.utcOffset * 60000 - 3600000;
  for (let day = 0; day < (complete ? 3 : 2); day++) for (let index = 0; index < 2; index++) {
    result.items.push({ id: 'fixture:response:' + day + ':' + index, action: index ? 'dismissed' : 'accepted', occurredAt: start - day * 86400000 + index * 1000, timeZone: clock.timeZone, utcOffset: clock.utcOffset });
  }
  return result;
}
