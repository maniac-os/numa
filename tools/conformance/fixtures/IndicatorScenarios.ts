// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { SourceReading } from '../../../packages/core/src/context/SourceContext.ts';
import type { IndicatorInput, IndicatorSeries } from '../../../packages/core/src/context/ContextIndicators.ts';

// Synthetic inputs for the ContextIndicators vectors.

export type IndicatorScenario = 'complete' | 'low_coverage' | 'expired' | 'not_worn' | 'empty';
export const INDICATOR_SCENARIOS: IndicatorScenario[] = ['complete', 'low_coverage', 'expired', 'not_worn', 'empty'];
function observation(kind: string, at: number, value: number): SourceReading {
  return { id: 'fixture:indicators:1:' + kind + ':' + at, kind, source: 'fixture.indicators.' + kind,
    origin: 'fixture', value, observedAt: at, receivedAt: at, quality: 'receipt_time_only',
    segmentId: 'fixture:indicators:boot', utcOffset: 0,
    unit: kind === 'steps_total' ? 'steps_since_boot' : kind === 'heart_rate' ? 'bpm' : kind === 'wear' ? 'boolean' : 'm/s2' };
}
function motion(at: number, value: number, duration: number): SourceReading {
  const item = observation('linear_acceleration_window', at, value);
  item.startTime = at - duration; item.endTime = at; item.coverageMs = duration;
  item.sampleCount = Math.ceil(duration / 200) + 1; item.gapCount = 0; item.quality = 'window_aggregate';
  return item;
}
function pulse(at: number, value: number): SourceReading {
  const item = observation('heart_rate', at, value);
  item.startTime = at - 20000; item.endTime = at; item.sampleCount = 100;
  item.meanValue = value; item.minValue = value; item.maxValue = value;
  return item;
}
// A standalone input to the indicator calculator. It never receives a repository or writes data.
// Keep observation times anchored: recalculating must not make synthetic evidence fresh again.
export function indicatorScenarioInput(scenario: IndicatorScenario, anchor: number): IndicatorInput {
  const at = scenario === 'expired' ? anchor - 360000 : anchor;
  const steps: SourceReading[] = [observation('steps_total', at - 600000, 1000), observation('steps_total', at - 300000, 1120), observation('steps_total', at, 1300)];
  const linear: SourceReading[] = [];
  for (let index = 0; index < 30; index++) linear.push(motion(at - 1800000 + (index + 1) * 60000, scenario === 'not_worn' || index < 15 ? 0.1 : 0.3, 60000));
  const wear: SourceReading[] = [observation('wear', at - 1000, scenario === 'not_worn' ? 0 : 1)];
  const heart: SourceReading[] = [pulse(at, 80)];
  const midnightUtc = Math.floor(at / 86400000) * 86400000;
  for (let day = 1; day <= 3; day++) for (let slot = 0; slot < 4; slot++) {
    const end = midnightUtc - day * 86400000 + (9 + slot) * 3600000;
    heart.push(pulse(end, day === 1 && slot === 0 ? 95 : 70));
    wear.push(observation('wear', end - 1000, 1));
    linear.push(motion(end, 0.3, 20000));
  }
  if (scenario === 'not_worn') for (const item of steps) item.value = 1000;
  if (scenario === 'low_coverage') {
    steps.splice(0, 2);
    for (const item of linear) item.coverageMs = item.coverageMs! * 0.4;
  }
  const series: IndicatorSeries[] = [
    { kind: 'steps_total', status: 'available', complete: true, items: steps },
    { kind: 'linear_acceleration_window', status: 'available', complete: true, items: linear },
    { kind: 'wear', status: 'available', complete: true, items: wear },
    { kind: 'heart_rate', status: 'available', complete: true, items: heart }
  ];
  if (scenario === 'empty') for (const item of series) item.items = [];
  return { now: anchor, origin: 'fixture', series };
}
