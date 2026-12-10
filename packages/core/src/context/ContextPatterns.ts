// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import type { ContextOrigin, SourceReading } from './SourceContext.ts';
import { stepDelta, validReading } from './SourceContext.ts';
import type { StaySummary } from './SpatialContext.ts';
import { geographicDistance, validStay, STAY_RETENTION_MS } from './SpatialContext.ts';

export const PATTERN_VERSION = 'context-patterns/1';
export interface ContextClock { now: number; timeZone: string; utcOffset: number; }
export interface DeclaredCommitment { id: number; title: string; dueAt: number; }
export interface TimedResponse { id: string; action: string; occurredAt: number; timeZone: string; utcOffset: number; }
export interface ResponseSeries { status: string; complete: boolean; items: TimedResponse[]; }
export interface ResponseTrend { window: string; days: number; responses: number; accepted: number; dismissed: number; snoozed: number; corrected: number; completed: number; evidenceIds: string[]; }
export interface TemporalContext {
  version: string; computedAt: number; timeZone: string; utcOffset: number; hour: number;
  preferredSuggestionTime: string[]; preferenceSource: string; commitments: DeclaredCommitment[]; availability: string;
  responseStatus: string; responseTrends: ResponseTrend[];
}
export interface ActivityWindow { hour: number; days: number; activeDays: number; minimumCoverage: number; evidenceIds: string[]; }
export interface FrequentZone { latitude: number; longitude: number; radiusM: number; days: number; stays: number; lastAt: number; evidenceIds: string[]; }
export interface PatternResult {
  version: string; origin: ContextOrigin; computedAt: number; validUntil: number; activityValidUntil: number; zoneValidUntil: number; timeZone: string; utcOffset: number;
  activityStatus: string; zoneStatus: string; windows: ActivityWindow[]; zones: FrequentZone[];
  stayCount: number; latestStay: StaySummary | null;
}
export interface PatternInput {
  clock: ContextClock; origin: ContextOrigin; steps: SourceReading[]; stays: StaySummary[];
  stepsStatus: string; staysStatus: string; stepsComplete: boolean; staysComplete: boolean;
}
interface DayHour { key: string; hour: number; coverage: number; steps: number; ids: string[]; }
interface ZoneCluster { first: StaySummary; values: StaySummary[]; }
function validClock(clock: ContextClock): boolean {
  return Number.isSafeInteger(clock.now) && clock.now > 0 && !!clock.timeZone && Number.isInteger(clock.utcOffset) && Math.abs(clock.utcOffset) <= 840;
}
function localTime(at: number, offset: number): Date { return new Date(at - offset * 60000); }
function day(at: number, offset: number): string { return localTime(at, offset).toISOString().slice(0, 10); }
function comparable(zone: string | undefined, offset: number | undefined, clock: ContextClock): boolean {
  return zone === clock.timeZone && offset === clock.utcOffset;
}
export function deriveTemporal(clock: ContextClock, approvedWindows: string[], commitments: DeclaredCommitment[], responses: ResponseSeries = { status: 'available', complete: true, items: [] }): TemporalContext {
  const valid = validClock(clock), allowed = ['morning', 'afternoon', 'evening', 'open'];
  let windows = approvedWindows.filter((value, index) => allowed.includes(value) && approvedWindows.indexOf(value) === index);
  if (windows.includes('open')) windows = ['open'];
  const trends: ResponseTrend[] = [];
  const seen = new Set<string>();
  const items = responses.items.filter(value => {
    if (!value.id || seen.has(value.id) || !Number.isSafeInteger(value.occurredAt) || value.occurredAt > clock.now || value.occurredAt < clock.now - STAY_RETENTION_MS ||
      !['accepted', 'dismissed', 'snoozed', 'corrected', 'completed'].includes(value.action) || !comparable(value.timeZone, value.utcOffset, clock)) return false;
    seen.add(value.id); return true;
  });
  if (valid && responses.status === 'available' && responses.complete) for (const window of ['morning', 'afternoon', 'evening', 'other']) {
    const group = items.filter(value => {
      const hour = localTime(value.occurredAt, clock.utcOffset).getUTCHours();
      return window === (hour >= 8 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : hour >= 18 && hour < 22 ? 'evening' : 'other');
    });
    const days = new Set(group.map(value => day(value.occurredAt, clock.utcOffset))).size;
    if (group.length < 5 || days < 3) continue;
    trends.push({ window, days, responses: group.length, accepted: group.filter(value => value.action === 'accepted').length,
      dismissed: group.filter(value => value.action === 'dismissed').length, snoozed: group.filter(value => value.action === 'snoozed').length,
      corrected: group.filter(value => value.action === 'corrected').length, completed: group.filter(value => value.action === 'completed').length, evidenceIds: group.map(value => value.id) });
  }
  return { version: PATTERN_VERSION, computedAt: clock.now, timeZone: clock.timeZone, utcOffset: clock.utcOffset,
    hour: valid ? localTime(clock.now, clock.utcOffset).getUTCHours() : -1,
    preferredSuggestionTime: valid ? windows : [], preferenceSource: valid && windows.length ? 'approved_declaration' : 'unknown',
    commitments: valid ? commitments.filter(value => Number.isSafeInteger(value.id) && !!value.title && Number.isSafeInteger(value.dueAt) && value.dueAt >= clock.now && value.dueAt <= clock.now + 86400000)
      .slice().sort((a, b) => a.dueAt - b.dueAt).slice(0, 20) : [], availability: 'unknown', responseTrends: trends,
    responseStatus: !valid ? 'insufficient_data' : responses.status !== 'available' ? responses.status : !responses.complete ? 'history_limit' : trends.length ? 'available' : 'insufficient_data' };
}
export function derivePatterns(input: PatternInput): PatternResult {
  const c = input.clock, result: PatternResult = { version: PATTERN_VERSION, origin: input.origin, computedAt: c.now, validUntil: 0, activityValidUntil: 0, zoneValidUntil: 0,
    timeZone: c.timeZone, utcOffset: c.utcOffset, activityStatus: 'insufficient_data', zoneStatus: 'insufficient_data', windows: [], zones: [], stayCount: 0, latestStay: null };
  if (!validClock(c)) return result;
  if (input.stepsStatus !== 'available') result.activityStatus = input.stepsStatus;
  else if (!input.stepsComplete) result.activityStatus = 'history_limit';
  else {
    const ids = new Set<string>(), steps = input.steps.filter(value => {
      if (value.origin !== input.origin || value.kind !== 'steps_total' || value.unit !== 'steps_since_boot' || !validReading(value, c.now) || value.observedAt < c.now - STAY_RETENTION_MS || !comparable(value.timeZone, value.utcOffset, c) || ids.has(value.id)) return false;
      ids.add(value.id); return true;
    }).slice().sort((a, b) => a.observedAt - b.observedAt || a.id.localeCompare(b.id));
    const bins: DayHour[] = [];
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1], b = steps[i], elapsed = b.observedAt - a.observedAt, delta = stepDelta(a, b);
      const hour = localTime(a.observedAt, c.utcOffset).getUTCHours(), key = day(a.observedAt, c.utcOffset) + ':' + hour;
      if (delta === null || elapsed > 120000 || hour !== localTime(b.observedAt, c.utcOffset).getUTCHours() || day(a.observedAt, c.utcOffset) !== day(b.observedAt, c.utcOffset)) continue;
      let bin = bins.find(value => value.key === key);
      if (!bin) { bin = { key, hour, coverage: 0, steps: 0, ids: [] }; bins.push(bin); }
      bin.coverage += elapsed; bin.steps += delta; bin.ids.push(a.id, b.id);
    }
    const qualified = bins.filter(value => value.coverage >= 2880000);
    // Seven independently covered local days for each hourly window, not merely seven days since install.
    for (let hour = 0; hour < 24; hour++) {
      const days = qualified.filter(value => value.hour === hour), active = days.filter(value => value.steps > 0);
      if (days.length < 7) continue;
      const evidence = new Set(days.flatMap(value => value.ids));
      const expiry = Math.max(...steps.filter(value => evidence.has(value.id)).map(value => value.observedAt + 86400000));
      if (expiry <= c.now) { if (result.activityStatus !== 'available') result.activityStatus = 'stale'; continue; }
      result.activityStatus = 'available';
      result.activityValidUntil = result.activityValidUntil ? Math.min(result.activityValidUntil, expiry) : expiry;
      if (active.length / days.length >= 0.7) result.windows.push({ hour, days: days.length, activeDays: active.length,
        minimumCoverage: Math.min(...days.map(value => value.coverage)) / 3600000,
        evidenceIds: Array.from(new Set(days.flatMap(value => value.ids))) });
    }
  }
  if (input.staysStatus !== 'available') result.zoneStatus = input.staysStatus;
  else if (!input.staysComplete) result.zoneStatus = 'history_limit';
  else {
    const stays: StaySummary[] = [];
    for (const value of input.stays) {
      if (value.origin !== input.origin || !validStay(value, c.now) || !comparable(value.timeZone, value.utcOffset, c)) continue;
      const previous = stays.findIndex(item => item.id === value.id);
      if (previous < 0) stays.push(value); else if (stays[previous].lastAt < value.lastAt) stays[previous] = value;
    }
    const clusters: ZoneCluster[] = [];
    result.stayCount = stays.length;
    result.latestStay = stays.slice().sort((a, b) => b.lastAt - a.lastAt)[0] || null;
    for (const value of stays.sort((a, b) => a.firstAt - b.firstAt || a.id.localeCompare(b.id))) {
      let cluster = clusters.find(item => geographicDistance(item.first.latitude, item.first.longitude, value.latitude, value.longitude) <= 500);
      if (!cluster) { cluster = { first: value, values: [] }; clusters.push(cluster); }
      cluster.values.push(value);
    }
    for (const cluster of clusters) {
      const days = new Set(cluster.values.map(value => day(value.firstAt, value.utcOffset))).size;
      if (days < 3) continue;
      const lastAt = Math.max(...cluster.values.map(value => value.lastAt));
      if (lastAt + 86400000 <= c.now) { if (result.zoneStatus !== 'available') result.zoneStatus = 'stale'; continue; }
      result.zoneStatus = 'available';
      result.zones.push({ latitude: cluster.first.latitude, longitude: cluster.first.longitude,
        radiusM: Math.max(...cluster.values.map(value => geographicDistance(cluster.first.latitude, cluster.first.longitude, value.latitude, value.longitude) + value.radiusM)),
        days, stays: cluster.values.length, lastAt, evidenceIds: cluster.values.map(value => value.id) });
    }
    if (result.zones.length) result.zoneValidUntil = Math.min(...result.zones.map(value => value.lastAt + 86400000));
  }
  if (result.activityValidUntil <= c.now && result.activityStatus === 'available') { result.activityStatus = 'stale'; result.windows = []; }
  if (result.zoneValidUntil <= c.now && result.zoneStatus === 'available') { result.zoneStatus = 'stale'; result.zones = []; }
  const expiries = [result.activityValidUntil, result.zoneValidUntil].filter(value => value > c.now);
  result.validUntil = expiries.length ? Math.min(...expiries) : 0;
  return result;
}
