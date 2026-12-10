// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ContextOrigin, LocationFix } from './SourceContext.ts';
import { validFix } from './SourceContext.ts';

export const STAY_VERSION = 'probable-stay/1';
export const STAY_MIN_MS = 600000;
export const STAY_MAX_GAP_MS = 360000;
export const STAY_MAX_ACCURACY_M = 100;
export const STAY_RADIUS_M = 100;
export const STAY_RETENTION_MS = 14 * 86400000;
export interface StaySummary {
  id: string; version: string; origin: ContextOrigin; source: string; precision: string;
  firstAt: number; lastAt: number; latitude: number; longitude: number; radiusM: number;
  maxAccuracyM: number; samples: number; maxGapMs: number; segmentId: string;
  timeZone: string; utcOffset: number; endReason: string; continuous: boolean;
}
interface StayCandidate {
  first: LocationFix; lastAt: number; samples: number; x: number; y: number; z: number;
  maxDistance: number; maxAccuracy: number; maxGap: number; segmentId: string; timeZone: string; utcOffset: number;
}
export function geographicDistance(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const radians = Math.PI / 180, dLat = (bLat - aLat) * radians, dLon = (bLon - aLon) * radians;
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * radians) * Math.cos(bLat * radians) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, value))));
}
export function validStay(value: StaySummary, now: number): boolean {
  return !!value && value.version === STAY_VERSION && !!value.id && value.id.length <= 200 &&
    ['device', 'emulator', 'fixture'].includes(value.origin) && value.source === 'system_location' && value.precision === 'precise' &&
    value.continuous === false && Number.isSafeInteger(value.firstAt) && Number.isSafeInteger(value.lastAt) &&
    value.firstAt >= now - STAY_RETENTION_MS && value.lastAt <= now && value.lastAt - value.firstAt >= STAY_MIN_MS && value.lastAt - value.firstAt <= 21600000 &&
    Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90 && Number.isFinite(value.longitude) && Math.abs(value.longitude) <= 180 &&
    Number.isFinite(value.radiusM) && value.radiusM > 0 && value.radiusM <= 300 &&
    Number.isFinite(value.maxAccuracyM) && value.maxAccuracyM > 0 && value.maxAccuracyM <= STAY_MAX_ACCURACY_M &&
    Number.isSafeInteger(value.samples) && value.samples >= 3 && Number.isSafeInteger(value.maxGapMs) && value.maxGapMs > 0 && value.maxGapMs <= STAY_MAX_GAP_MS &&
    !!value.segmentId && !!value.timeZone && value.timeZone.length <= 100 && Number.isInteger(value.utcOffset) && Math.abs(value.utcOffset) <= 840 &&
    ['ongoing', 'observed_exit', 'uncertain_change', 'gap', 'suspended', 'invalid_fix', 'segment_changed', 'bounded_window'].includes(value.endReason);
}
export class StayAccumulator {
  private candidate: StayCandidate | null = null;
  reset(): void { this.candidate = null; }
  private begin(fix: LocationFix, segment: string, timeZone: string, offset: number): void {
    const lat = fix.latitude * Math.PI / 180, lon = fix.longitude * Math.PI / 180;
    this.candidate = { first: fix, lastAt: fix.observedAt, samples: 1, x: Math.cos(lat) * Math.cos(lon),
      y: Math.cos(lat) * Math.sin(lon), z: Math.sin(lat), maxDistance: 0, maxAccuracy: fix.accuracy,
      maxGap: 0, segmentId: segment, timeZone, utcOffset: offset };
  }
  snapshot(reason: string = 'ongoing'): StaySummary | null {
    const c = this.candidate;
    if (!c || c.samples < 3 || c.lastAt - c.first.observedAt < STAY_MIN_MS) return null;
    return { id: c.first.origin + ':stay:' + c.segmentId + ':' + c.first.observedAt, version: STAY_VERSION,
      origin: c.first.origin, source: 'system_location', precision: 'precise', firstAt: c.first.observedAt, lastAt: c.lastAt,
      latitude: Math.atan2(c.z, Math.sqrt(c.x * c.x + c.y * c.y)) * 180 / Math.PI,
      longitude: Math.atan2(c.y, c.x) * 180 / Math.PI, radiusM: Math.min(300, 2 * c.maxDistance + c.maxAccuracy),
      maxAccuracyM: c.maxAccuracy, samples: c.samples, maxGapMs: c.maxGap, segmentId: c.segmentId,
      timeZone: c.timeZone, utcOffset: c.utcOffset, endReason: reason, continuous: false };
  }
  end(reason: string): StaySummary | null { const value = this.snapshot(reason); this.reset(); return value; }
  observe(fix: LocationFix, segment: string, timeZone: string, offset: number, now: number): StaySummary | null {
    if (!validFix(fix, now) || !Number.isSafeInteger(fix.observedAt) || fix.accuracy > STAY_MAX_ACCURACY_M ||
      !segment || !timeZone || !Number.isInteger(offset) || Math.abs(offset) > 840) return this.end('invalid_fix');
    const c = this.candidate;
    if (!c) { this.begin(fix, segment, timeZone, offset); return null; }
    if (fix.observedAt < c.lastAt) return null; // Out-of-order fixes cannot move a stay backwards.
    if (fix.observedAt === c.lastAt) return null; // Cached fixes cannot manufacture independent evidence.
    const gap = fix.observedAt - c.lastAt, distance = geographicDistance(c.first.latitude, c.first.longitude, fix.latitude, fix.longitude);
    let reason = '';
    if (fix.origin !== c.first.origin || segment !== c.segmentId || timeZone !== c.timeZone || offset !== c.utcOffset) reason = 'segment_changed';
    else if (gap > STAY_MAX_GAP_MS) reason = 'gap';
    else if (fix.observedAt - c.first.observedAt > 21600000) reason = 'bounded_window';
    else if (distance > STAY_RADIUS_M) reason = distance - c.maxAccuracy - fix.accuracy > STAY_RADIUS_M ? 'observed_exit' : 'uncertain_change';
    if (reason) { const previous = this.end(reason); this.begin(fix, segment, timeZone, offset); return previous; }
    const lat = fix.latitude * Math.PI / 180, lon = fix.longitude * Math.PI / 180;
    c.samples++; c.lastAt = fix.observedAt; c.x += Math.cos(lat) * Math.cos(lon); c.y += Math.cos(lat) * Math.sin(lon); c.z += Math.sin(lat);
    c.maxDistance = Math.max(c.maxDistance, distance); c.maxAccuracy = Math.max(c.maxAccuracy, fix.accuracy); c.maxGap = Math.max(c.maxGap, gap);
    return this.snapshot();
  }
}
