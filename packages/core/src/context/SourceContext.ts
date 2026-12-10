// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export type ContextOrigin = 'device' | 'emulator' | 'fixture';
export type SourceStatus = 'available' | 'unsupported' | 'permission_denied' | 'configuration_required' | 'account_required' | 'unavailable' | 'insufficient_data' | 'stale';
export interface SourceReading {
  id: string; kind: string; source: string; origin: ContextOrigin;
  observedAt: number; receivedAt: number; value: number; unit: string;
  minValue?: number; maxValue?: number; meanValue?: number;
  gapCount?: number; trigger?: string;
  coverageMs?: number; timeZone?: string;
  quality: string; localDay?: string; utcOffset?: number; sensorTimestamp?: number; sampleCount?: number; segmentId?: string; startTime?: number; endTime?: number;
}
export interface SourceState { kind: string; status: SourceStatus; updatedAt: number; }
export interface LocationFix { latitude: number; longitude: number; accuracy: number; observedAt: number; origin: ContextOrigin; }
export function validReading(item: SourceReading, now: number): boolean {
  if (!item.id || !item.source || !Number.isFinite(item.value) || !Number.isSafeInteger(item.observedAt) || item.observedAt > now || item.observedAt < 0 || item.quality === 'invalid') return false;
  if ((item.kind === 'sleep' || item.kind === 'workout') && (!Number.isFinite(item.startTime) || !Number.isFinite(item.endTime) || item.endTime! <= item.startTime! || item.endTime! > now)) return false;
  if (item.kind === 'steps_total' || item.kind === 'steps_daily') return Number.isSafeInteger(item.value) && item.value >= 0;
  if (item.kind === 'wear') return item.value === 0 || item.value === 1;
  if (item.kind === 'heart_rate') return item.value > 0 && item.unit === 'bpm';
  return ['acceleration', 'linear_acceleration', 'acceleration_window', 'linear_acceleration_window', 'sleep', 'workout'].includes(item.kind) && item.value >= 0;
}
export function stepDelta(before: SourceReading, after: SourceReading): number | null {
  if (!before.segmentId || !after.segmentId || !Number.isSafeInteger(before.value) || before.value < 0 || !Number.isSafeInteger(after.value) || after.value < 0 || before.segmentId !== after.segmentId || before.kind !== 'steps_total' || after.kind !== before.kind || before.origin !== after.origin || before.source !== after.source || after.observedAt <= before.observedAt || after.value < before.value) return null;
  return after.value - before.value;
}
export function validFix(fix: LocationFix, now: number): boolean {
  return Number.isFinite(fix.latitude) && Math.abs(fix.latitude) <= 90 && Number.isFinite(fix.longitude) && Math.abs(fix.longitude) <= 180 && Number.isFinite(fix.accuracy) && fix.accuracy > 0 && fix.observedAt <= now && now - fix.observedAt <= 300000;
}
export function retentionMs(kind: string): number { return (kind === 'sleep' || kind === 'workout' ? 30 : 14) * 86400000; }
export function retainedReadings(items: SourceReading[], now: number, origin: ContextOrigin): SourceReading[] {
  return items.filter(item => item.origin === origin && validReading(item, now) && now - item.observedAt <= retentionMs(item.kind));
}

export function contextScenario(now: number): SourceReading[] {
  return [
    { id: 'fixture:wear', kind: 'wear', value: 0, unit: 'boolean', source: 'fixture.not-worn', origin: 'fixture', observedAt: now, receivedAt: now, quality: 'synthetic' },
    { id: 'fixture:heart', kind: 'heart_rate', value: 80, unit: 'bpm', source: 'fixture.heart', origin: 'fixture', observedAt: now, receivedAt: now, quality: 'synthetic' },
    { id: 'fixture:steps', kind: 'steps_total', value: 42, unit: 'steps_since_boot', source: 'fixture.steps', origin: 'fixture', observedAt: now, receivedAt: now, quality: 'synthetic' }
  ];
}

export function observedStepsToday(items: SourceReading[], now: number): number {
  const sorted = items.filter(item => item.kind === 'steps_total' && validReading(item, now)).slice().sort((a, b) => a.observedAt - b.observedAt);
  let total = 0;
  for (let i = 1; i < sorted.length; i++) {
    const before = sorted[i - 1], after = sorted[i];
    if (before.localDay !== new Date(now).toDateString() || after.localDay !== before.localDay || before.utcOffset !== new Date(now).getTimezoneOffset() || after.utcOffset !== before.utcOffset) continue;
    const delta = stepDelta(before, after); if (delta !== null) total += delta;
  }
  return total;
}
